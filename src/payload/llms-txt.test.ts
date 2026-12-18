// Contract for llms.txt and llms-full.txt (payload/llms-txt.ts). The llms.txt
// summary: its blockquote says
// what the home page's meta description says, so the site describes itself in
// one voice; a home page with no description of its own, or one that is still
// a proposal, leaves the site default. Needs no database.
//
// Run locally: pnpm exec tsx src/payload/llms-txt.test.ts

import type { BasePayload, Where } from 'payload';
import {
  FULL_TEXT_BUDGET,
  NOTE_LIMIT,
  ROOT_BUDGET,
  SECTION_BUDGET,
  readLlmsFull,
  readLlmsSection,
  readLlmsTxt,
  readLlmsTxtPart,
} from './llms-txt';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

const SITE_DEFAULT = 'Bike repair and servicing in Hebden Bridge.';
const HOME = 'Independent bike workshop in Hebden Bridge: same-week servicing.';

type Row = {
  id?: number;
  slug: string;
  title?: string;
  proposed?: boolean;
  layout?: unknown[];
  seo?: { description?: string | null; noindex?: boolean };
};

// Evaluates the Where shapes readLlmsTxt sends to Pages: `and`, `or`,
// `equals`, `not_equals`, `exists`, `in`, `like`, and field paths like
// `seo.noindex`.
function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'and') return (value as Where[]).every((w) => matches(row, w));
    if (key === 'or') return (value as Where[]).some((w) => matches(row, w));
    const field: unknown = key
      .split('.')
      .reduce<unknown>(
        (at, part) =>
          at && typeof at === 'object' ? Reflect.get(at, part) : undefined,
        row,
      );
    const test = value as Record<string, unknown>;
    if ('equals' in test) return field === test.equals;
    if ('not_equals' in test) return field !== test.not_equals;
    if ('exists' in test) return (field !== undefined) === test.exists;
    if ('in' in test) return (test.in as unknown[]).includes(field);
    if ('like' in test)
      return String(field)
        .toLowerCase()
        .includes(String(test.like).toLowerCase());
    throw new Error(`fake payload: unsupported filter ${key}`);
  });
}

type Item = { slug: string; title: string; metaDescription?: string };

// Answers the reads the llms.txt files make: the settings global, Pages from
// `rows` filtered by the query's own Where and paged by its limit, and the
// items of each content collection in `items`.
function fakePayload(rows: Row[], items: Record<string, Item[]> = {}) {
  const pages = rows.map((row, index) => ({ id: index + 1, ...row }));
  const window = <T>(docs: T[], args: { limit?: number; page?: number }) => {
    const limit = args.limit ?? 10;
    const start = ((args.page ?? 1) - 1) * limit;
    return {
      docs: docs.slice(start, start + limit),
      hasNextPage: start + limit < docs.length,
    };
  };
  return {
    findGlobal: async () => ({
      brandName: 'Fernhill Bike Workshop',
      defaultSeo: { description: SITE_DEFAULT },
      contact: { email: 'hello@fernhill.test', phone: null, address: null },
    }),
    find: async (args: {
      collection: string;
      where?: Where;
      page?: number;
      limit?: number;
    }) =>
      args.collection === 'pages'
        ? window(
            pages.filter((row) => matches(row, args.where ?? {})),
            args,
          )
        : window(items[args.collection] ?? [], args),
    collections: Object.fromEntries(
      Object.keys(items).map((slug) => [
        slug,
        {
          config: {
            labels: { plural: 'Case studies' },
            flattenedFields: ['title', 'slug', 'metaDescription'].map(
              (name) => ({ name }),
            ),
          },
        },
      ]),
    ),
    logger: { warn: () => undefined },
  } as unknown as BasePayload;
}

const summary = (text: string) =>
  text.split('\n').find((line) => line.startsWith('> '));

async function main(): Promise<void> {
  const BASE = 'https://fernhill.test';

  const own = await readLlmsTxt(
    fakePayload([{ slug: 'home', seo: { description: HOME } }]),
    BASE,
    [],
  );
  check(
    'the summary is the home page meta description',
    summary(own) === `> ${HOME}`,
    String(summary(own)),
  );

  const proposed = await readLlmsTxt(
    fakePayload([{ slug: 'home', proposed: true, seo: { description: HOME } }]),
    BASE,
    [],
  );
  check(
    'a proposed home page is not public: its description stays out',
    summary(proposed) === `> ${SITE_DEFAULT}` && !proposed.includes(HOME),
    String(summary(proposed)),
  );

  for (const [label, rows] of [
    ['no description', [{ slug: 'home', seo: { description: '  ' } }]],
    ['no home page', []],
  ] as const) {
    const text = await readLlmsTxt(fakePayload([...rows]), BASE, []);
    check(
      `${label}: the summary is the site default`,
      summary(text) === `> ${SITE_DEFAULT}`,
      String(summary(text)),
    );
  }

  // An agent that reads only the top of the file learns how to act: the
  // send_message tool and its HTTP endpoint come before the page index.
  const actions = own.indexOf('## Actions');
  check(
    'agent actions and the full-text link come before the page index',
    actions > 0 &&
      own.indexOf(`${BASE}/llms-full.txt`) > 0 &&
      own.indexOf(`${BASE}/llms-full.txt`) < actions &&
      (own.indexOf('## Pages') === -1 || actions < own.indexOf('## Pages')),
  );
  check(
    'the actions name the endpoint the site serves',
    own.includes(`POST ${BASE}/api/v1/send-message`),
  );
  check(
    'only the contact details the site has are listed',
    own.includes('- Email: hello@fernhill.test') && !own.includes('- Phone:'),
  );

  // llms-full.txt: the text of the pages the site lists, page by page.
  const text = (value: string) => ({ blockType: 'text', body: value });
  const full =
    (await readLlmsFull(
      fakePayload([
        {
          slug: 'home',
          title: 'Home',
          layout: [text('Open Tuesday to Sunday.')],
        },
        {
          slug: 'prices',
          title: 'Prices',
          layout: [text('Full service: £95.')],
        },
        {
          slug: 'thanks',
          title: 'Thanks',
          seo: { noindex: true },
          layout: [text('Thanks for booking.')],
        },
        {
          slug: 'draft-offer',
          title: 'Offer',
          proposed: true,
          layout: [text('Half price.')],
        },
      ]),
      BASE,
    )) ?? '';
  check(
    'llms-full.txt carries each listed page under its address',
    full.includes('## Prices') &&
      full.includes(`${BASE}/prices`) &&
      full.includes('Full service: £95.'),
    full,
  );
  check(
    'pages kept out of search or still proposed stay out',
    !full.includes('Thanks for booking.') && !full.includes('Half price.'),
    full,
  );

  const homeLast = await readLlmsFull(
    fakePayload([
      { slug: 'faq', title: 'FAQ', layout: [text('y'.repeat(150_000))] },
      {
        slug: 'home',
        title: 'Home',
        layout: [text('Open Tuesday to Sunday.')],
      },
    ]),
    BASE,
  );
  check(
    'the home page comes first, and a page too long for one file goes to the next part',
    homeLast !== null &&
      homeLast.indexOf('## Home') > 0 &&
      homeLast.includes('Open Tuesday to Sunday.') &&
      !homeLast.includes('## FAQ') &&
      homeLast.includes(`${BASE}/llms-full.txt?part=2`),
    String(homeLast).slice(0, 400),
  );
  const faqPart = await readLlmsFull(
    fakePayload([
      { slug: 'faq', title: 'FAQ', layout: [text('y'.repeat(150_000))] },
      { slug: 'home', title: 'Home', layout: [text('Open.')] },
    ]),
    BASE,
    { part: 2 },
  );
  check(
    'every part stays within the read limit, cutting a page longer than one',
    faqPart !== null &&
      faqPart.includes('## FAQ') &&
      faqPart.length <= FULL_TEXT_BUDGET &&
      faqPart.includes(`read the rest at ${BASE}/faq`) &&
      faqPart.includes(`It starts at ${BASE}/llms-full.txt`),
    String(faqPart?.length),
  );

  // --- a small site: one file --------------------------------------------
  const small = fakePayload([
    { slug: 'home', title: 'Home', seo: { description: HOME } },
    {
      slug: 'prices',
      title: 'Prices',
      seo: { description: 'Service prices.' },
    },
    { slug: 'services', title: 'Services' },
    { slug: 'services/wheel-truing', title: 'Wheel truing' },
    { slug: 'services/e-bikes', title: 'E-bike servicing' },
    {
      slug: 'about',
      title: 'About',
      seo: { description: `${'We fix bikes and we love it. '.repeat(10)}` },
    },
  ]);
  const smallRoot = await readLlmsTxt(small, BASE, []);
  check(
    'a small site lists every page in its root, with no section files',
    [
      `(${BASE})`,
      `(${BASE}/prices)`,
      `(${BASE}/services/wheel-truing)`,
      `(${BASE}/services/e-bikes)`,
      `(${BASE}/about)`,
    ].every((url) => smallRoot.includes(url)) &&
      !/\/[^/\s]+\/llms\.txt/.test(smallRoot.replace(`${BASE}/llms.txt`, '')) &&
      smallRoot.length <= ROOT_BUDGET,
    smallRoot,
  );
  check(
    'so its section addresses answer not found',
    (await readLlmsSection(small, BASE, 'services', 1, [])) === null &&
      (await readLlmsFull(small, BASE, { section: 'services' }, [])) === null,
  );
  const aboutLine = smallRoot
    .split('\n')
    .find((line) => line.includes(`(${BASE}/about)`));
  const aboutNote = aboutLine?.split('): ')[1] ?? '';
  check(
    `notes are cut at a word to about ${NOTE_LIMIT} characters`,
    aboutNote.length <= NOTE_LIMIT &&
      aboutNote.endsWith('…') &&
      aboutNote.startsWith('We fix bikes'),
    aboutNote,
  );
  const smallFull = await readLlmsFull(small, BASE, {}, []);
  check(
    "a small site's llms-full.txt is one file with every page",
    smallFull !== null &&
      smallFull.includes('## Wheel truing') &&
      !smallFull.includes('part=2'),
  );

  // --- a large CMS site: a short root and a file per section ---------------
  const blurb = (n: number) =>
    `Post ${n}: ${'how to keep a commuter bike running through a wet winter, '.repeat(4)}`;
  const large: Row[] = [
    { slug: 'home', title: 'Home', seo: { description: HOME } },
    { slug: 'pricing', title: 'Pricing', seo: { description: 'Prices.' } },
    { slug: 'about', title: 'About' },
    { slug: 'contact', title: 'Contact' },
    { slug: 'thanks', title: 'Thanks', seo: { noindex: true } },
    { slug: 'blog', title: 'Blog', seo: { description: 'Workshop notes.' } },
    ...Array.from({ length: 900 }, (_, n) => ({
      slug: `blog/post-${n}`,
      title: `Keeping a commuter bike going, part ${n}`,
      seo: { description: blurb(n) },
      layout: [text(`Body of post ${n}. ${'Chain care matters. '.repeat(60)}`)],
    })),
    ...Array.from({ length: 40 }, (_, n) => ({
      slug: `guides/${n < 20 ? 'brakes' : 'gears'}/guide-${n}`,
      title: `Guide ${n}`,
      layout: [text(`Guide ${n} text.`)],
    })),
    { slug: 'guides/brakes', title: 'Brake guides' },
    ...Array.from({ length: 12 }, (_, n) => ({
      slug: `area-${n}`,
      title: `Bike repair in area ${n}`,
      seo: { description: `Collection and repair around area ${n}.` },
    })),
  ];
  const studies = Array.from({ length: 30 }, (_, n) => ({
    slug: `study-${n}`,
    title: `Fleet study ${n}`,
    metaDescription: `How fleet ${n} cut downtime.`,
  }));
  const site = fakePayload(large, { 'case-studies': studies });
  const collections = [{ slug: 'case-studies' }] as never;
  const root = await readLlmsTxt(site, BASE, collections);
  check(
    `the root of a large site stays within ${ROOT_BUDGET} characters`,
    root.length <= ROOT_BUDGET,
    `${root.length} characters`,
  );
  const sectionLinks = [...root.matchAll(/\]\((\S+\/llms\.txt)\)/g)].map(
    (m) => m[1],
  );
  check(
    'it links one llms.txt per section, by full URL',
    [
      `${BASE}/blog/llms.txt`,
      `${BASE}/guides/llms.txt`,
      `${BASE}/case-studies/llms.txt`,
    ].every((url) => sectionLinks.includes(url)),
    sectionLinks.join(' '),
  );
  check(
    'it keeps the summary, the full-text link and the actions ahead of the key pages',
    [
      `(${BASE})`,
      `(${BASE}/pricing)`,
      `(${BASE}/about)`,
      `(${BASE}/contact)`,
    ].every((url) => root.includes(url)) &&
      summary(root) === `> ${HOME}` &&
      root.indexOf(`${BASE}/llms-full.txt`) < root.indexOf('## Actions') &&
      root.indexOf('## Actions') < root.indexOf('## Key pages'),
    root,
  );

  // Every file the root leads to, parts included.
  const files = new Map<string, string>([[`${BASE}/llms.txt`, root]]);
  const queue = [...sectionLinks];
  while (queue.length) {
    const url = queue.shift()!;
    if (files.has(url)) continue;
    const parsed = new URL(url);
    const key = parsed.pathname.split('/')[1];
    const body = await readLlmsSection(
      site,
      BASE,
      decodeURIComponent(key),
      Number(parsed.searchParams.get('part') ?? 1),
      collections,
    );
    if (body === null) {
      check(`${url} answers`, false);
      continue;
    }
    files.set(url, body);
    for (const m of body.matchAll(/\]\((\S+\/llms\.txt(?:\?part=\d+)?)\)/g))
      queue.push(m[1]);
  }
  const sectionFiles = [...files].filter(([url]) => url !== `${BASE}/llms.txt`);
  check(
    `section files stay under ${SECTION_BUDGET} characters, a large one split into parts`,
    sectionFiles.every(([, body]) => body.length <= SECTION_BUDGET) &&
      sectionFiles.some(([url]) => url === `${BASE}/blog/llms.txt?part=2`),
    sectionFiles.map(([url, body]) => `${url} ${body.length}`).join('\n'),
  );
  check(
    'each section file has an H1, a summary and H2 groups only',
    sectionFiles.every(([, body]) => {
      const lines = body.split('\n');
      return (
        lines[0].startsWith('# ') &&
        lines.filter((line) => line.startsWith('# ')).length === 1 &&
        summary(body) !== undefined &&
        !lines.some((line) => line.startsWith('###'))
      );
    }),
  );
  const linked = new Set(
    [...files.values()].flatMap((body) =>
      [...body.matchAll(/\]\((https:\/\/[^)\s]+)\)/g)].map((m) => m[1]),
    ),
  );
  const expected = [
    ...large
      .filter((row) => !row.seo?.noindex)
      .map((row) => (row.slug === 'home' ? BASE : `${BASE}/${row.slug}`)),
    ...studies.map((item) => `${BASE}/${item.slug}`),
  ];
  const missing = expected.filter((url) => !linked.has(url));
  check(
    'the root and the section files together list every page',
    missing.length === 0 && !linked.has(`${BASE}/thanks`),
    missing.slice(0, 5).join(' '),
  );
  check(
    'every link is a full URL on the site',
    [...files.values()].every(
      (body) =>
        ![...body.matchAll(/\]\(([^)\s]+)\)/g)].some(
          (m) => !m[1].startsWith(`${BASE}`),
        ),
    ),
  );
  const notes = [...files.values()].flatMap((body) =>
    body
      .split('\n')
      .filter((line) => line.startsWith('- ['))
      .map((line) => line.split('): ')[1] ?? ''),
  );
  check(
    `every note is at most about ${NOTE_LIMIT} characters`,
    notes.every((n) => n.length <= NOTE_LIMIT),
    notes.find((n) => n.length > NOTE_LIMIT),
  );
  const guides = files.get(`${BASE}/guides/llms.txt`) ?? '';
  check(
    'a section groups its pages under the page they sit beneath',
    guides.includes('## Brake guides') && guides.includes('## Gears'),
    guides.slice(0, 600),
  );

  // llms-full.txt split per section.
  const fullRoot = await readLlmsFull(site, BASE, {}, collections);
  const blogFull = await readLlmsFull(
    site,
    BASE,
    { section: 'blog' },
    collections,
  );
  check(
    "the root llms-full.txt keeps the top-level pages and links each section's file",
    fullRoot !== null &&
      fullRoot.length <= FULL_TEXT_BUDGET &&
      fullRoot.includes(`(${BASE}/blog/llms-full.txt)`) &&
      fullRoot.includes(`(${BASE}/guides/llms-full.txt)`) &&
      !fullRoot.includes('Body of post') &&
      !fullRoot.includes('case-studies/llms-full.txt'),
    String(fullRoot).slice(0, 600),
  );
  let blogParts = 0;
  let blogText = '';
  for (let part = 1; ; part++) {
    const body = await readLlmsFull(
      site,
      BASE,
      { section: 'blog', part },
      collections,
    );
    if (body === null) break;
    blogParts = part;
    blogText += body;
    if (body.length > FULL_TEXT_BUDGET)
      check(`blog full part ${part} size`, false);
  }
  check(
    "a section's llms-full.txt carries its pages' text, in parts within the read limit",
    blogFull !== null &&
      blogParts > 1 &&
      blogText.includes('Body of post 0.') &&
      blogText.includes('Body of post 899.') &&
      !blogText.includes('Guide 3 text.'),
    `${blogParts} parts`,
  );
  check(
    'a collection has no llms-full.txt: its items are not dumped',
    (await readLlmsFull(
      site,
      BASE,
      { section: 'case-studies' },
      collections,
    )) === null,
  );
  check(
    'a part past the last, or an unknown section, answers not found',
    (await readLlmsSection(site, BASE, 'blog', 99, collections)) === null &&
      (await readLlmsSection(site, BASE, 'nope', 1, collections)) === null,
  );

  // A request for a section that cannot exist answers without a site scan.
  let reads = 0;
  const counted = new Proxy(site, {
    get: (target, key) =>
      key === 'find'
        ? (...args: unknown[]) => {
            reads++;
            return (target.find as (...a: unknown[]) => unknown)(...args);
          }
        : Reflect.get(target, key),
  });
  const unknown = await readLlmsSection(
    counted,
    BASE,
    'wp-admin',
    1,
    collections,
  );
  check(
    'an unknown section answers not found after one read',
    unknown === null && reads === 1,
    `${reads} reads`,
  );

  // With more sections than the root holds, the rest continue in
  // /llms.txt?part=N files that the root lists, each saying what it covers.
  const many = fakePayload([
    { slug: 'home', title: 'Home' },
    ...Array.from({ length: 400 }, (_, n) => [
      {
        slug: `topic-${n}`,
        title: `Topic number ${n}`,
        seo: {
          description: `All about topic ${n}, its history and its uses in practice.`,
        },
      },
      { slug: `topic-${n}/one`, title: `One` },
    ]).flat(),
  ]);
  const manyRoot = await readLlmsTxt(many, BASE, []);
  const rootParts = [manyRoot];
  for (let part = 2; ; part++) {
    const next = await readLlmsTxtPart(many, BASE, part, []);
    if (next === null) break;
    rootParts.push(next);
  }
  const rootText = rootParts.join('\n');
  check(
    'a root with many sections stays in budget and continues in parts it lists',
    manyRoot.length <= ROOT_BUDGET &&
      rootParts.length > 1 &&
      rootParts.slice(1).every((body) => body.length <= SECTION_BUDGET) &&
      Array.from(
        { length: 400 },
        (_, n) => `(${BASE}/topic-${n}/llms.txt)`,
      ).every((url) => rootText.includes(url)) &&
      manyRoot.includes(`(${BASE}/llms.txt?part=2): Sections: Topic number`),
    `${manyRoot.length} characters, ${rootParts.length} parts\n${manyRoot.slice(-500)}`,
  );
  const blogPart1 = files.get(`${BASE}/blog/llms.txt`) ?? '';
  check(
    'part 1 of a split section says what each other part covers',
    /\(https:\/\/fernhill\.test\/blog\/llms\.txt\?part=2\): Blog: Keeping a commuter bike going, part \d+ to Keeping/.test(
      blogPart1,
    ),
    blogPart1.slice(0, 700),
  );

  // A build whose section routes the layer sync withheld links no section
  // file: the root lists the pages itself, continuing in its own parts.
  process.env.KITE_LLMS_SECTION_ROUTES = '0';
  try {
    const plain: string[] = [];
    for (let part = 1; ; part++) {
      const body = await readLlmsTxtPart(site, BASE, part, collections);
      if (body === null) break;
      plain.push(body);
    }
    const plainText = plain.join('\n');
    const plainLinks = new Set(
      [...plainText.matchAll(/\]\((https:\/\/[^)\s]+)\)/g)].map((m) => m[1]),
    );
    check(
      'without section routes the root links no section file and still lists every page',
      plain[0].length <= ROOT_BUDGET &&
        !/\/[^/\s]+\/llms\.txt/.test(
          plainText.replaceAll(`${BASE}/llms.txt`, ''),
        ) &&
        expected.every((url) => plainLinks.has(url)) &&
        (await readLlmsSection(site, BASE, 'blog', 1, collections)) === null,
      `${plain.length} parts; missing ${expected
        .filter((u) => !plainLinks.has(u))
        .slice(0, 3)
        .join(' ')}`,
    );
    const plainFull = await readLlmsFull(site, BASE, {}, collections);
    check(
      'and its llms-full.txt covers every page itself',
      plainFull !== null &&
        !plainFull.includes('/blog/llms-full.txt') &&
        plainFull.includes(`${BASE}/llms-full.txt?part=2`),
    );
  } finally {
    delete process.env.KITE_LLMS_SECTION_ROUTES;
  }

  // A site whose top-level pages alone overflow the root moves them to a
  // section of their own.
  const wide = fakePayload([
    { slug: 'home', title: 'Home' },
    { slug: 'contact', title: 'Contact' },
    ...Array.from({ length: 80 }, (_, n) => ({
      slug: `town-${n}`,
      title: `Bike repair in town ${n}`,
      seo: {
        description: `Mobile bike repair and collection around town ${n}.`,
      },
    })),
  ]);
  const wideRoot = await readLlmsTxt(wide, BASE, []);
  const others = await readLlmsSection(wide, BASE, 'pages', 1, []);
  const withPagesSection = fakePayload([
    { slug: 'home', title: 'Home' },
    { slug: 'pages', title: 'Resources', seo: { description: 'Guides.' } },
    { slug: 'pages/a', title: 'A' },
    ...Array.from({ length: 80 }, (_, n) => ({
      slug: `town-${n}`,
      title: `Bike repair in town ${n}`,
      seo: {
        description: `Mobile bike repair and collection around town ${n}.`,
      },
    })),
  ]);
  const collided = await readLlmsTxt(withPagesSection, BASE, []);
  check(
    "the overflow section never takes a site section's address",
    collided.includes(`[Resources](${BASE}/pages/llms.txt)`) &&
      collided.includes(`[Other pages](${BASE}/pages-2/llms.txt)`) &&
      (
        await readLlmsSection(withPagesSection, BASE, 'pages-2', 1, [])
      )?.includes(`(${BASE}/town-79)`) === true,
    collided.slice(-700),
  );
  check(
    'top-level pages that overflow the root move to /pages/llms.txt',
    wideRoot.length <= ROOT_BUDGET &&
      wideRoot.includes(`(${BASE}/pages/llms.txt)`) &&
      wideRoot.includes(`(${BASE}/contact)`) &&
      others !== null &&
      others.includes(`(${BASE}/town-79)`),
    wideRoot,
  );

  if (failures > 0) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log('\nAll llms.txt checks passed');
}

void main();
