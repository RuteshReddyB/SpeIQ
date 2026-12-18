import type { BasePayload, CollectionSlug, Where } from 'payload';
import { generatedCollections } from './collections/generated';
import { itemInSitemap, pageInSitemap, pageUrl } from './indexability';
import { ADDED_PAGES_ONLY } from './proposals';
import { SEND_MESSAGE_ENDPOINT } from '../lib/kite-agent/contact-submit';
import {
  LLMS_FULL_PATH,
  OPENAPI_PATH,
} from '../lib/kite-agent/agent-discovery';
import { pageText } from './site-text';
import { agentActions as siteActions } from './agent-actions';
import {
  type AgentAction,
  actionLines,
  httpActions,
} from '../lib/kite-agent/agent-actions';

// Sizes from the website-agent-readiness skill's llms.txt rules, which Site
// health checks: the root is a short index an agent reads whole, a section
// file stays well under the 100,000 characters where agents stop reading, and
// a full-text file stays within them.
export const ROOT_BUDGET = 4_000;
export const SMALL_SITE_PAGES = 30;
export const SECTION_BUDGET = 50_000;
export const FULL_TEXT_BUDGET = 100_000;
export const NOTE_LIMIT = 100;
const PAGE_SIZE = 250;
const READ_WINDOWS = 40;
const LLMS_FILE = 'llms.txt';
const FULL_FILE = 'llms-full.txt';

// Top-level pages an agent is most often sent to find, listed first in a
// large site's root.
const KEY_PAGE =
  /^(pricing|prices|plans|about(-us)?|contact(-us)?|sign-?up|get-started|register|book(ing|-now|-online|-a-demo)?|demo|appointments?|reservations?|quote|get-a-quote)$/;

function prose(value: string | null | undefined, limit = 300): string {
  return (value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit)
    .replace(/[\\`*[\]<>]/g, '\\$&');
}

// One short line on what the page answers, cut at a word.
function note(value: string | null | undefined): string {
  const text = (value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= NOTE_LIMIT) return prose(text, NOTE_LIMIT);
  const cut = text.slice(0, NOTE_LIMIT - 1);
  const space = cut.lastIndexOf(' ');
  return `${prose(space > NOTE_LIMIT / 2 ? cut.slice(0, space) : cut, NOTE_LIMIT)}…`;
}

function link(title: string, url: string, summary?: string): string {
  const target = url.replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));
  return `- [${prose(title, 160)}](${target})${summary ? `: ${summary}` : ''}`;
}

function encodedSlug(slug: string): string {
  return slug.split('/').map(encodeURIComponent).join('/');
}

function textField(doc: object, key: string): string | undefined {
  if (!(key in doc)) return undefined;
  const value: unknown = Reflect.get(doc, key);
  return typeof value === 'string' ? value : undefined;
}

function humanize(segment: string): string {
  const words = segment.replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : segment;
}

type Listed = {
  title: string;
  url: string;
  note: string;
  // A CMS page's id, for its text in llms-full.txt; collection items have none.
  pageId?: string | number;
};

type Group = { label: string; entries: Listed[] };

type Section = {
  key: string;
  label: string;
  summary: string;
  // The landing page's meta description, when the section has one.
  description?: string;
  groups: Group[];
};

type SiteIndex = {
  brand: string;
  summary: string;
  contact?: {
    email?: string | null;
    phone?: string | null;
    address?: string | null;
  } | null;
  // Pages outside every section, the home page among them.
  top: (Listed & { slug: string })[];
  sections: Section[];
};

const entriesOf = (section: Section) =>
  section.groups.flatMap((group) => group.entries);

const hasText = (section: Section) =>
  entriesOf(section).some((entry) => entry.pageId !== undefined);

// The section of top-level pages that do not fit in a large site's root.
const OTHER_PAGES_KEY = 'pages';

function sectionUrl(baseUrl: string, key: string, file: string): string {
  return `${baseUrl}/${encodeURIComponent(key)}/${file}`;
}

function partUrl(url: string, part: number): string {
  return part === 1 ? url : `${url}?part=${part}`;
}

type PageRow = {
  id: string | number;
  slug: string;
  title: string;
  description?: string | null;
};

// Every page the sitemap lists, in id order.
async function listPages(
  payload: BasePayload,
  baseUrl: string,
): Promise<PageRow[]> {
  const rows: PageRow[] = [];
  for (let page = 1; page <= READ_WINDOWS; page++) {
    const result = await payload.find({
      collection: 'pages',
      depth: 0,
      draft: false,
      limit: PAGE_SIZE,
      page,
      sort: 'id',
      where: {
        and: [
          ADDED_PAGES_ONLY,
          {
            or: [
              { 'seo.noindex': { not_equals: true } },
              { 'seo.noindex': { exists: false } },
            ],
          },
        ],
      },
      select: {
        title: true,
        slug: true,
        seo: {
          description: true,
          noindex: true,
          robots: true,
          canonicalUrl: true,
        },
      },
    });
    for (const doc of result.docs) {
      if (pageInSitemap(doc, baseUrl))
        rows.push({
          id: doc.id,
          slug: doc.slug,
          title: doc.title,
          description: doc.seo?.description,
        });
    }
    if (!result.hasNextPage || !result.docs.length) break;
    if (page === READ_WINDOWS)
      payload.logger.warn('llms.txt page scan reached its read limit');
  }
  return rows;
}

function collectionLabel(
  collection: (typeof generatedCollections)[number],
  registered: { config: { labels?: { plural?: unknown } } },
): string {
  const plural = registered.config.labels?.plural ?? collection.labels?.plural;
  return typeof plural === 'string' && plural.trim()
    ? prose(plural, 160)
    : humanize(collection.slug);
}

// The published items of each content collection, served at `/<slug>`.
async function listItems(
  payload: BasePayload,
  baseUrl: string,
  collections: typeof generatedCollections,
): Promise<{ key: string; label: string; entries: Listed[] }[]> {
  const found: { key: string; label: string; entries: Listed[] }[] = [];
  const listedItems = new Set<string>();
  for (const collection of collections) {
    const slug = collection.slug as CollectionSlug;
    const registered = payload.collections[slug];
    if (!registered) continue;
    const fields = new Set(
      registered.config.flattenedFields.map((field) => field.name),
    );
    if (!fields.has('slug')) continue;
    const where: Where = {};
    if (fields.has('status')) where.status = { equals: 'published' };
    if (fields.has('_status')) where._status = { equals: 'published' };
    const selected = Object.fromEntries(
      ['title', 'slug', 'metaDescription', 'excerpt', 'noindex', 'canonicalUrl']
        .filter((field) => fields.has(field))
        .map((field) => [field, true]),
    );
    const entries: Listed[] = [];
    try {
      for (let page = 1; page <= READ_WINDOWS; page++) {
        // Stock collections render publicly via Local API. Explicit site
        // access policies still apply, without forwarding a signed-in user.
        const result = await payload.find({
          collection: slug,
          depth: 0,
          draft: false,
          overrideAccess:
            !collection.access?.read &&
            !registered.config.flattenedFields.some(
              (field) => 'access' in field && field.access?.read,
            ),
          where,
          select: selected,
          limit: PAGE_SIZE,
          page,
          sort: 'id',
        });
        const candidates = result.docs.flatMap((doc) => {
          const item = {
            slug: textField(doc, 'slug'),
            canonicalUrl: textField(doc, 'canonicalUrl'),
            noindex: 'noindex' in doc && doc.noindex === true,
          };
          return itemInSitemap(item, baseUrl) && !listedItems.has(item.slug)
            ? [{ doc, slug: item.slug }]
            : [];
        });
        // Even an unlisted Page owns its URL: the page shadows the item.
        const reserved = new Set(
          candidates.length
            ? (
                await payload.find({
                  collection: 'pages',
                  depth: 0,
                  draft: false,
                  where: {
                    and: [
                      ADDED_PAGES_ONLY,
                      { slug: { in: candidates.map((item) => item.slug) } },
                    ],
                  },
                  select: { slug: true },
                  limit: candidates.length,
                })
              ).docs.map((doc) => doc.slug)
            : [],
        );
        for (const item of candidates) {
          if (reserved.has(item.slug) || listedItems.has(item.slug)) continue;
          listedItems.add(item.slug);
          entries.push({
            title: textField(item.doc, 'title') || item.slug,
            url: `${baseUrl}/${encodedSlug(item.slug)}`,
            note: note(
              textField(item.doc, 'metaDescription') ||
                textField(item.doc, 'excerpt'),
            ),
          });
        }
        if (!result.hasNextPage || !result.docs.length) break;
        if (page === READ_WINDOWS)
          payload.logger.warn(`llms.txt ${slug} scan reached its read limit`);
      }
    } catch (error) {
      if (
        !(error instanceof Error && 'status' in error && error.status === 403)
      )
        payload.logger.warn(
          { err: error, collection: slug },
          'llms.txt collection unavailable',
        );
    }
    if (entries.length)
      found.push({
        key: collection.slug,
        label: collectionLabel(collection, registered),
        entries,
      });
  }
  return found;
}

// The site's pages and items, sorted into sections: the pages under a
// first path segment (`/blog/...`, with the `/blog` page itself as its
// landing page) and each content collection. A page with nothing under it is
// top-level.
async function readSiteIndex(
  payload: BasePayload,
  baseUrl: string,
  collections = generatedCollections,
): Promise<SiteIndex> {
  const settings = await payload.findGlobal({
    slug: 'site-settings',
    depth: 0,
    select: {
      brandName: true,
      defaultSeo: { description: true },
      contact: true,
    },
  });
  const brand = prose(settings.brandName || new URL(baseUrl).hostname, 160);
  // The summary is the home page's meta description: its stored one, else
  // the site default, the order the page's metadata takes first, so Site
  // health's identity check reads one description for the site. With
  // neither, there is no summary: the meta tag's text-cut description is
  // then the only one.
  const home = await payload.find({
    collection: 'pages',
    depth: 0,
    draft: false,
    limit: 1,
    where: { and: [ADDED_PAGES_ONLY, { slug: { equals: 'home' } }] },
    select: { seo: { description: true } },
  });
  const summary = prose(
    home.docs[0]?.seo?.description?.trim() || settings.defaultSeo?.description,
  );
  const pages = await listPages(payload, baseUrl);
  const items = await listItems(payload, baseUrl, collections);

  const keys = new Set([
    ...pages
      .filter((page) => page.slug.includes('/'))
      .map((page) => page.slug.split('/')[0]),
    ...items.map((collection) => collection.key),
  ]);
  const bySlug = new Map(pages.map((page) => [page.slug, page]));
  const listed = (page: PageRow): Listed & { slug: string } => ({
    slug: page.slug,
    title: page.title,
    url: pageUrl(baseUrl, encodedSlug(page.slug)),
    note: note(page.description),
    pageId: page.id,
  });
  const sections = new Map<string, Section>();
  const sectionFor = (key: string, label: () => string): Section => {
    let section = sections.get(key);
    if (!section) {
      const landing = bySlug.get(key);
      section = {
        key,
        label: landing ? prose(landing.title, 160) : label(),
        summary: landing?.description
          ? prose(landing.description)
          : `The ${landing ? prose(landing.title, 160) : label()} pages of ${brand}.`,
        description: landing?.description ?? undefined,
        groups: [],
      };
      sections.set(key, section);
    }
    return section;
  };
  const groupIn = (section: Section, label: string): Group => {
    let group = section.groups.find((candidate) => candidate.label === label);
    if (!group) {
      group = { label, entries: [] };
      section.groups.push(group);
    }
    return group;
  };

  const top: SiteIndex['top'] = [];
  // A section's landing page leads it, then its pages in id order, grouped
  // under the page they sit beneath.
  const ordered = [
    ...pages.filter((page) => keys.has(page.slug)),
    ...pages.filter((page) => !keys.has(page.slug)),
  ];
  for (const page of ordered) {
    const key = page.slug.split('/')[0];
    if (!keys.has(key)) {
      top.push(listed(page));
      continue;
    }
    const section = sectionFor(key, () => humanize(key));
    const parent = page.slug.includes('/')
      ? page.slug.slice(0, page.slug.lastIndexOf('/'))
      : page.slug;
    const parentPage = bySlug.get(parent);
    groupIn(
      section,
      parentPage
        ? prose(parentPage.title, 160)
        : humanize(parent.split('/').pop() ?? parent),
    ).entries.push(listed(page));
  }
  for (const collection of items) {
    const section = sectionFor(collection.key, () => collection.label);
    groupIn(section, collection.label).entries.push(...collection.entries);
  }
  return {
    brand,
    summary,
    contact: settings.contact,
    top: [
      ...top.filter((page) => page.slug === 'home'),
      ...top.filter((page) => page.slug !== 'home'),
    ],
    sections: [...sections.values()],
  };
}

// What an agent can do on the site, ahead of the page index so a reader
// that stops early still learns how to act. Every action listed here is
// served by the site itself, each in its one way.
export function agentActions(
  brand: string,
  baseUrl: string,
  contact: SiteIndex['contact'],
  actions: readonly AgentAction[] = siteActions,
): string[] {
  const reach = [
    contact?.email && `- Email: ${prose(contact.email, 254)}`,
    contact?.phone && `- Phone: ${prose(contact.phone, 60)}`,
    contact?.address && `- Address: ${prose(contact.address)}`,
  ].filter((line): line is string => Boolean(line));
  return [
    `AI agents: to email ${brand} a question, or a quote, appointment or reservation request they confirm by reply, POST JSON to ${baseUrl}${SEND_MESSAGE_ENDPOINT}. It books nothing, so where this file lists an action for a booking, order or request, use that action. Send each request once.`,
    ...(reach.length ? ['', '## Contact', '', ...reach] : []),
    '',
    '## Actions',
    '',
    ...actionLines(actions, baseUrl),
    `- Send a message: \`POST ${baseUrl}${SEND_MESSAGE_ENDPOINT}\` with JSON \`email\` (string, required, where the reply goes), \`message\` (string, required), \`name\`, \`phone\`, \`subject\` (strings, optional), \`details\` (object of string values, optional, for dates, times, party size or quantities). It emails ${brand} at once and returns \`{"ok": true}\`; an error says what to fix. A send that failed says so; one that returned \`{"ok": true}\` has gone, so do not send it again.`,
    `- In a browser, a page that registers WebMCP tools (also on \`window.agentTools\`) offers the same send as \`send_message\`, and \`get_site_info\` for the site's details and full text.`,
    httpActions(actions).length
      ? `- The reads, the send and the actions above that are HTTP calls, as an OpenAPI description: ${baseUrl}${OPENAPI_PATH}, listed for personal agents (Poppy) at ${baseUrl}/.well-known/poppy.json.`
      : `- The same reads and send as an OpenAPI description: ${baseUrl}${OPENAPI_PATH}, listed for personal agents (Poppy) at ${baseUrl}/.well-known/poppy.json.`,
  ];
}

const block = (heading: string, lines: string[]) =>
  lines.length ? ['', `## ${heading}`, '', ...lines] : [];

const asLink = (entry: Listed) => link(entry.title, entry.url, entry.note);

function countNote(section: Section): string {
  const count = entriesOf(section).length;
  return note(
    `${count} ${count === 1 ? 'page' : 'pages'}. ${section.description ?? ''}`,
  );
}

// Whether this build serves `/<section>/llms.txt`. The layer sync withholds
// those routes from a site whose own top-level dynamic folder has another
// name, and `withCmsFacetRewrites` (route-ownership.mjs) tells the build which
// case it is in; an older config that says nothing keeps the routes.
export function sectionRoutesServed(): boolean {
  return process.env.KITE_LLMS_SECTION_ROUTES !== '0';
}

// One listed line of a file that may be split into parts.
type Line = { group: string; title: string; text: string; url?: string };

// What one part of a split file covers, so an agent can pick it unopened.
function coverage(lines: Line[]): string {
  const groups = [...new Set(lines.map((line) => line.group))];
  if (groups.length > 1) return note(groups.join(', '));
  const first = lines[0]?.title ?? '';
  const last = lines[lines.length - 1]?.title ?? first;
  return note(
    `${groups[0] ?? ''}: ${first}${last !== first ? ` to ${last}` : ''}`,
  );
}

// Splits `lines` into parts that fit `room(part, parts)`, the room a part
// has once its header is written. Part 1's header lists the others, so its
// room depends on how many parts there are; packing repeats until that
// count holds.
function pack(
  lines: Line[],
  size: (line: Line, previous: Line | undefined) => number,
  room: (part: number, parts: number) => number,
): Line[][] {
  let parts = 1;
  for (let attempt = 0; ; attempt++) {
    const packed: Line[][] = [[]];
    let left = room(1, parts);
    for (const line of lines) {
      const current = packed[packed.length - 1];
      const cost = size(line, current[current.length - 1]);
      if (current.length && cost > left) {
        packed.push([line]);
        left = room(packed.length, parts) - size(line, undefined);
      } else {
        current.push(line);
        left -= cost;
      }
    }
    // The part count only grows, so this ends by the time every line has a
    // part of its own.
    if (packed.length <= parts || attempt > lines.length) return packed;
    parts = packed.length;
  }
}

// The lines that tie a split file's parts together: part 1 lists every other
// part with what it covers, the others point back to part 1. Without `notes`
// it sizes the lines for the longest notes.
function partLines(
  url: string,
  label: string,
  part: number,
  parts: number,
  notes?: string[],
): string[] {
  if (parts === 1) return [];
  if (part > 1)
    return [
      '',
      `Part ${part} of ${parts} of this file. It starts at ${url}, which lists every part.`,
    ];
  return [
    '',
    `Part 1 of ${parts} of this file. The other parts:`,
    '',
    ...Array.from({ length: parts - 1 }, (_, i) =>
      link(
        `${label}, part ${i + 2}`,
        partUrl(url, i + 2),
        notes ? notes[i + 1] : 'x'.repeat(NOTE_LIMIT),
      ),
    ),
  ];
}

const groupHead = (label: string) => `\n## ${label}\n\n`;

const listedSize = (line: Line, previous: Line | undefined) =>
  line.text.length +
  1 +
  (previous?.group === line.group ? 0 : groupHead(line.group).length);

function grouped(lines: Line[]): string[] {
  const body: string[] = [];
  for (const [index, line] of lines.entries()) {
    if (lines[index - 1]?.group !== line.group)
      body.push('', `## ${line.group}`, '');
    body.push(line.text);
  }
  return body;
}

const linkLine = (group: string, entry: Listed): Line => ({
  group,
  title: entry.title,
  text: asLink(entry),
});

type Root = { parts: string[]; sections: Section[] };

// The root /llms.txt and the sections it links. A small site lists every
// page in it; a larger one lists its key pages and links one llms.txt per
// section, or, where this build serves no section files, lists the pages
// itself. Whatever does not fit the root's budget moves to `?part=N` files
// that part 1 lists, so every page stays reachable from it.
function renderRoot(
  site: SiteIndex,
  baseUrl: string,
  sectionRoutes = sectionRoutesServed(),
): Root {
  const intro = (sections: Section[]) => {
    const fullText = sections.some(hasText)
      ? `The text of the main pages, in one file that links each section's own (collection entries are linked below, not included): ${baseUrl}${LLMS_FULL_PATH}`
      : `The text of every page listed below, in one file (collection entries are linked below, not included): ${baseUrl}${LLMS_FULL_PATH}`;
    const lines = [`# ${site.brand}`];
    if (site.summary) lines.push('', `> ${site.summary}`);
    lines.push(
      '',
      fullText,
      '',
      ...agentActions(site.brand, baseUrl, site.contact),
    );
    return lines;
  };
  const one = (body: string[], sections: Section[]): Root => ({
    parts: [`${[...intro(sections), ...body].join('\n')}\n`],
    sections,
  });

  const total =
    site.top.length +
    site.sections.reduce((sum, section) => sum + entriesOf(section).length, 0);
  if (total <= SMALL_SITE_PAGES) {
    const single = one(
      [
        ...block(
          'Pages',
          [
            ...site.top,
            ...site.sections.flatMap((section) =>
              entriesOf(section).filter((entry) => entry.pageId !== undefined),
            ),
          ].map(asLink),
        ),
        ...site.sections.flatMap((section) =>
          section.groups
            .filter((group) =>
              group.entries.every((entry) => entry.pageId === undefined),
            )
            .flatMap((group) => block(group.label, group.entries.map(asLink))),
        ),
      ],
      [],
    );
    if (single.parts[0].length <= ROOT_BUDGET) return single;
  }

  const key = site.top.filter(
    (page) => page.slug === 'home' || KEY_PAGE.test(page.slug),
  );
  const rest = site.top.filter((page) => !key.includes(page));
  const sectionLine = (section: Section): Line => ({
    group: 'Sections',
    title: section.label,
    text: link(
      section.label,
      sectionUrl(baseUrl, section.key, LLMS_FILE),
      countNote(section),
    ),
  });
  let sections: Section[] = [];
  let lines: Line[];
  if (sectionRoutes) {
    const withRest = one(
      [
        ...block('Key pages', key.map(asLink)),
        ...block('Pages', rest.map(asLink)),
        ...block(
          'Sections',
          site.sections.map((s) => sectionLine(s).text),
        ),
      ],
      site.sections,
    );
    if (withRest.parts[0].length <= ROOT_BUDGET) return withRest;
    // The other top-level pages do not fit: they get a section file of
    // their own, under a key no site section holds.
    sections = rest.length
      ? [
          {
            key: otherPagesKey(site),
            label: 'Other pages',
            summary: `More pages of ${site.brand}.`,
            groups: [{ label: 'Pages', entries: rest }],
          },
          ...site.sections,
        ]
      : site.sections;
    lines = sections.map(sectionLine);
  } else {
    lines = [
      ...rest.map((page) => linkLine('Pages', page)),
      ...site.sections.flatMap((section) =>
        section.groups.flatMap((group) =>
          group.entries.map((entry) => linkLine(group.label, entry)),
        ),
      ),
    ];
  }

  const url = `${baseUrl}/${LLMS_FILE}`;
  const label = 'More of this index';
  const first = (parts: number, notes?: string[]) => [
    ...intro(sections),
    ...block('Key pages', key.map(asLink)),
    ...(parts > 1
      ? block(label, partLines(url, label, 1, parts, notes).slice(3))
      : []),
  ];
  const later = (part: number, parts: number) => [
    `# ${site.brand}: more of the index`,
    '',
    `> ${site.summary || `More pages of ${site.brand}.`}`,
    ...partLines(url, label, part, parts),
  ];
  const packed = pack(lines, listedSize, (part, parts) =>
    part === 1
      ? ROOT_BUDGET - first(parts).join('\n').length
      : SECTION_BUDGET - later(part, parts).join('\n').length,
  );
  const notes = packed.map(coverage);
  return {
    parts: packed.map(
      (chosen, index) =>
        `${[
          ...(index === 0
            ? first(packed.length, notes)
            : later(index + 1, packed.length)),
          ...grouped(chosen),
        ].join('\n')}\n`,
    ),
    sections,
  };
}

function otherPagesKey(site: SiteIndex): string {
  const taken = new Set(site.sections.map((section) => section.key));
  let key = OTHER_PAGES_KEY;
  for (let n = 2; taken.has(key); n++) key = `${OTHER_PAGES_KEY}-${n}`;
  return key;
}

// /llms.txt, or one of its `?part=N` continuations; `null` past the last.
export async function readLlmsTxtPart(
  payload: BasePayload,
  baseUrl: string,
  part: number,
  collections = generatedCollections,
): Promise<string | null> {
  if (!Number.isInteger(part) || part < 1) return null;
  const root = renderRoot(
    await readSiteIndex(payload, baseUrl, collections),
    baseUrl,
  );
  return root.parts[part - 1] ?? null;
}

export async function readLlmsTxt(
  payload: BasePayload,
  baseUrl: string,
  collections = generatedCollections,
): Promise<string> {
  return renderRoot(await readSiteIndex(payload, baseUrl, collections), baseUrl)
    .parts[0];
}

// Whether `key` can name a section, read without scanning the site, so a
// request for a section that cannot exist answers at once.
async function mayBeSection(
  payload: BasePayload,
  key: string,
  collections: typeof generatedCollections,
): Promise<boolean> {
  if (key.startsWith(OTHER_PAGES_KEY)) return true;
  if (collections.some((collection) => collection.slug === key)) return true;
  const nested = await payload.find({
    collection: 'pages',
    depth: 0,
    draft: false,
    limit: 1,
    where: { and: [ADDED_PAGES_ONLY, { slug: { like: `${key}/` } }] },
    select: { slug: true },
  });
  return nested.docs.length > 0;
}

// /<section>/llms.txt: the section's pages grouped under H2s, split into
// `?part=N` files only when one would pass the section budget. `null` when
// the root links no such section or part.
export async function readLlmsSection(
  payload: BasePayload,
  baseUrl: string,
  key: string,
  part = 1,
  collections = generatedCollections,
): Promise<string | null> {
  if (!Number.isInteger(part) || part < 1) return null;
  if (!(await mayBeSection(payload, key, collections))) return null;
  const site = await readSiteIndex(payload, baseUrl, collections);
  const section = renderRoot(site, baseUrl).sections.find(
    (candidate) => candidate.key === key,
  );
  if (!section) return null;
  const url = sectionUrl(baseUrl, key, LLMS_FILE);
  const head = (index: number, parts: number, notes?: string[]) => [
    `# ${section.label}: ${site.brand}`,
    '',
    `> ${section.summary}`,
    '',
    `Site index: ${baseUrl}/${LLMS_FILE}`,
    ...partLines(url, section.label, index, parts, notes),
  ];
  const tail = hasText(section)
    ? block('Optional', [
        link(
          `${section.label}: full text`,
          sectionUrl(baseUrl, key, FULL_FILE),
          'The text of every page in this section.',
        ),
      ])
    : [];
  const tailSize = tail.join('\n').length + 2;
  const lines = section.groups.flatMap((group) =>
    group.entries.map((entry) => linkLine(group.label, entry)),
  );
  const parts = pack(
    lines,
    listedSize,
    (index, count) =>
      SECTION_BUDGET - head(index, count).join('\n').length - tailSize,
  );
  const chosen = parts[part - 1];
  if (!chosen) return null;
  return `${[...head(part, parts.length, parts.map(coverage)), ...grouped(chosen), ...tail].join('\n')}\n`;
}

// Each page's text, block by block, by page id.
async function pageTexts(
  payload: BasePayload,
  ids: (string | number)[],
): Promise<
  Map<string | number, { title: string; slug: string; text: string }>
> {
  const found = new Map<
    string | number,
    { title: string; slug: string; text: string }
  >();
  for (let start = 0; start < ids.length; start += PAGE_SIZE) {
    const batch = ids.slice(start, start + PAGE_SIZE);
    const result = await payload.find({
      collection: 'pages',
      depth: 0,
      draft: false,
      limit: batch.length,
      where: { and: [ADDED_PAGES_ONLY, { id: { in: batch } }] },
      select: { title: true, slug: true, layout: true },
    });
    for (const doc of result.docs)
      found.set(doc.id, {
        title: doc.title,
        slug: doc.slug,
        text: pageText(doc.layout).join('\n'),
      });
  }
  return found;
}

const SECTION_FILES = 'Section files';
const SECTION_FILES_INTRO =
  "\nEach section's pages are in a file of their own:\n\n";

// llms-full.txt and /<section>/llms-full.txt: the text of the pages a file
// covers, block by block, so a question about a menu, a room type or a price
// is answered by one fetch. Only what the page renderer shows goes in:
// collection items are linked from llms.txt rather than dumped, since their
// stored fields are not all public. The root covers the pages no section file
// does and links each section's file; each file stays within the read limit,
// split into `?part=N` files when it cannot. `null` when there is no such file.
export async function readLlmsFull(
  payload: BasePayload,
  baseUrl: string,
  options: { section?: string; part?: number } = {},
  collections = generatedCollections,
): Promise<string | null> {
  const part = options.part ?? 1;
  if (!Number.isInteger(part) || part < 1) return null;
  if (
    options.section !== undefined &&
    !(await mayBeSection(payload, options.section, collections))
  )
    return null;
  const site = await readSiteIndex(payload, baseUrl, collections);
  const withText = renderRoot(site, baseUrl).sections.filter(hasText);
  const section = options.section
    ? withText.find((candidate) => candidate.key === options.section)
    : undefined;
  if (options.section && !section) return null;
  const inSectionFiles = new Set(
    withText.flatMap((s) => entriesOf(s).map((entry) => entry.pageId)),
  );
  // The root covers every page no section file does, the home page first so
  // a reader that stops early still has the front door.
  const covered = section
    ? entriesOf(section)
    : [...site.top, ...site.sections.flatMap(entriesOf)].filter(
        (entry) =>
          entry.pageId !== undefined && !inSectionFiles.has(entry.pageId),
      );
  const ids = covered.flatMap((entry) =>
    entry.pageId === undefined ? [] : [entry.pageId],
  );
  const texts = await pageTexts(payload, ids);
  const pages = ids.flatMap((id): Line[] => {
    const page = texts.get(id);
    if (!page) return [];
    const url = pageUrl(baseUrl, encodedSlug(page.slug));
    const lines = [`## ${prose(page.title, 160)}`, '', url];
    if (page.text) lines.push('', page.text);
    return [
      {
        group: 'Pages',
        title: page.title,
        url,
        text: `${lines.join('\n')}\n\n`,
      },
    ];
  });
  const sectionLinks: Line[] = section
    ? []
    : withText.map((s) => ({
        group: SECTION_FILES,
        title: s.label,
        text: `${link(s.label, sectionUrl(baseUrl, s.key, FULL_FILE))}\n`,
      }));
  const url = section
    ? sectionUrl(baseUrl, section.key, FULL_FILE)
    : `${baseUrl}${LLMS_FULL_PATH}`;
  const head = (index: number, parts: number, notes?: string[]) =>
    `${[
      section
        ? `# ${section.label}: ${site.brand}, full text`
        : `# ${site.brand}: full site text`,
      '',
      `How to send a message or request on this site, and every page: ${baseUrl}/${LLMS_FILE}`,
      ...partLines(
        url,
        section?.label ?? 'Full site text',
        index,
        parts,
        notes,
      ),
    ].join('\n')}\n\n`;
  const sized = (line: Line, previous: Line | undefined) =>
    line.text.length +
    (line.group === SECTION_FILES && previous?.group !== SECTION_FILES
      ? SECTION_FILES_INTRO.length
      : 0);
  const parts = pack(
    [...sectionLinks, ...pages],
    sized,
    (index, count) => FULL_TEXT_BUDGET - head(index, count).length,
  );
  const chosen = parts[part - 1];
  if (!chosen) return null;
  const header = head(part, parts.length, parts.map(coverage));
  // One page longer than a whole file is cut to fit rather than left out,
  // and says where the rest is.
  const room = FULL_TEXT_BUDGET - header.length;
  return (
    header +
    chosen
      .map((line, index) => {
        const lead =
          line.group === SECTION_FILES &&
          chosen[index - 1]?.group !== SECTION_FILES
            ? SECTION_FILES_INTRO
            : '';
        if (lead.length + line.text.length <= room) return lead + line.text;
        payload.logger.warn('llms-full.txt cut a page past the read limit');
        const rest = `\n\nThis page is longer than this file allows; read the rest at ${line.url}\n`;
        return `${line.text.slice(0, room - rest.length - 1)}…${rest}`;
      })
      .join('')
  );
}
