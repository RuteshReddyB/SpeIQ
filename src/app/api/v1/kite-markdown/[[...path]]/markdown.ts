// How the markdown route turns a page's HTML into markdown. Copied with
// route.ts on every publish, so it imports nothing.

export const MARKDOWN_HEADERS = {
  'content-type': 'text/markdown; charset=utf-8',
  vary: 'Accept',
  // Short and never stale: the CDN kept older markdown across publishes.
  'cache-control': 'public, max-age=0, s-maxage=60',
};
export const MAX_HTML_BYTES = 5_000_000;
export const FETCH_TIMEOUT_MS = 10_000;

// Never content: page chrome, code, controls and anything a reader cannot see.
const DROPPED = new Set([
  'head',
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'iframe',
  'object',
  'video',
  'audio',
  'nav',
  'form',
  'button',
  'select',
  'textarea',
  'dialog',
]);
// Page chrome only outside <main>; inside it they belong to the content.
const CHROME = new Set(['header', 'footer']);
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);
const BLOCK = new Set([
  'p',
  'div',
  'section',
  'article',
  'main',
  'aside',
  'figure',
  'figcaption',
  'details',
  'summary',
  'dl',
  'dt',
  'dd',
  'address',
  'header',
  'footer',
]);

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  middot: '·',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  times: '×',
  deg: '°',
};

export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, name: string) => {
      if (name[0] === '#') {
        const code =
          name[1] === 'x' || name[1] === 'X'
            ? parseInt(name.slice(2), 16)
            : parseInt(name.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      return ENTITIES[name.toLowerCase()] ?? match;
    },
  );
}

export function parseAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern =
    /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (const match of source.matchAll(pattern)) {
    attributes[match[1].toLowerCase()] = decodeEntities(
      match[2] ?? match[3] ?? match[4] ?? '',
    );
  }
  return attributes;
}

type Frame =
  | { kind: 'link'; href: string | null; parts: string[] }
  | { kind: 'quote'; parts: string[] }
  | { kind: 'cell'; parts: string[] };

type Table = { rows: string[][]; row: string[] | null; headed: boolean };

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!(?:[^>])*>|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|[^<]+|</g;

function absolute(url: string, base: string): string | null {
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  try {
    const resolved = new URL(trimmed, base);
    return resolved.protocol === 'http:' ||
      resolved.protocol === 'https:' ||
      resolved.protocol === 'mailto:' ||
      resolved.protocol === 'tel:'
      ? resolved.href
      : null;
  } catch {
    return null;
  }
}

function inline(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function tidy(markdown: string): string {
  return markdown
    .replace(/\*\*\s*\*\*/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// The visible text of an HTML fragment as markdown: headings, paragraphs,
// lists, links, emphasis, quotes, code and tables. Everything in DROPPED goes,
// and so do header/footer outside <main> when `dropChrome` is set.
export function htmlToMarkdown(
  html: string,
  base: string,
  dropChrome: boolean,
): string {
  const root: string[] = [];
  const frames: Frame[] = [];
  const lists: { ordered: boolean; count: number }[] = [];
  const tables: Table[] = [];
  let skipping: { tag: string; depth: number } | null = null;
  let pre = 0;
  let mainDepth = 0;

  const sink = () => (frames.length ? frames[frames.length - 1].parts : root);
  const emit = (text: string) => sink().push(text);
  const block = () => emit('\n\n');

  for (const match of html.matchAll(TOKEN)) {
    const [token, closing, rawTag, rawAttributes] = match;
    if (rawTag === undefined) {
      if (skipping || token.startsWith('<!')) continue;
      const text = decodeEntities(token);
      emit(pre ? text : text.replace(/\s+/g, ' '));
      continue;
    }
    const tag = rawTag.toLowerCase();
    const selfClosing = rawAttributes.trimEnd().endsWith('/');

    if (skipping) {
      if (tag === skipping.tag && !VOID.has(tag) && !selfClosing) {
        skipping.depth += closing ? -1 : 1;
        if (skipping.depth === 0) skipping = null;
      }
      continue;
    }

    if (!closing) {
      const attributes = parseAttributes(rawAttributes);
      // Streamed Suspense content arrives in `<div hidden id="S:…">`.
      const hidden =
        ('hidden' in attributes && !(attributes.id ?? '').startsWith('S:')) ||
        attributes['aria-hidden'] === 'true';
      const chrome = dropChrome && mainDepth === 0 && CHROME.has(tag);
      if (DROPPED.has(tag) || hidden || chrome) {
        if (!VOID.has(tag) && !selfClosing) skipping = { tag, depth: 1 };
        continue;
      }
      if (tag === 'main') mainDepth++;
      if (/^h[1-6]$/.test(tag)) {
        block();
        emit(`${'#'.repeat(Number(tag[1]))} `);
      } else if (BLOCK.has(tag)) {
        block();
      } else if (tag === 'br') {
        emit(pre ? '\n' : '  \n');
      } else if (tag === 'hr') {
        emit('\n\n---\n\n');
      } else if (tag === 'ul' || tag === 'ol') {
        emit(lists.length ? '\n' : '\n\n');
        lists.push({ ordered: tag === 'ol', count: 0 });
      } else if (tag === 'li') {
        const list = lists[lists.length - 1];
        const indent = '  '.repeat(Math.max(lists.length - 1, 0));
        const marker = list?.ordered ? `${++list.count}.` : '-';
        emit(`\n${indent}${marker} `);
      } else if (tag === 'a') {
        frames.push({
          kind: 'link',
          href: absolute(attributes.href ?? '', base),
          parts: [],
        });
      } else if (tag === 'strong' || tag === 'b') {
        emit('**');
      } else if (tag === 'em' || tag === 'i') {
        emit('_');
      } else if (tag === 'code' && !pre) {
        emit('`');
      } else if (tag === 'pre') {
        pre++;
        emit('\n\n```\n');
      } else if (tag === 'blockquote') {
        frames.push({ kind: 'quote', parts: [] });
      } else if (tag === 'img') {
        const alt = inline(attributes.alt ?? '');
        const src = absolute(attributes.src ?? '', base);
        if (alt && src) emit(`![${alt}](${src})`);
      } else if (tag === 'table') {
        tables.push({ rows: [], row: null, headed: false });
        block();
      } else if (tag === 'tr') {
        const table = tables[tables.length - 1];
        if (table) table.row = [];
      } else if (tag === 'td' || tag === 'th') {
        const table = tables[tables.length - 1];
        if (table && tag === 'th' && table.rows.length === 0)
          table.headed = true;
        frames.push({ kind: 'cell', parts: [] });
      }
      continue;
    }

    if (tag === 'main') mainDepth = Math.max(mainDepth - 1, 0);
    if (/^h[1-6]$/.test(tag) || BLOCK.has(tag)) {
      block();
    } else if (tag === 'ul' || tag === 'ol') {
      lists.pop();
      emit(lists.length ? '' : '\n\n');
    } else if (tag === 'strong' || tag === 'b') {
      emit('**');
    } else if (tag === 'em' || tag === 'i') {
      emit('_');
    } else if (tag === 'code' && !pre) {
      emit('`');
    } else if (tag === 'pre') {
      pre = Math.max(pre - 1, 0);
      emit('\n```\n\n');
    } else if (tag === 'a') {
      const frame = frames[frames.length - 1];
      if (frame?.kind !== 'link') continue;
      frames.pop();
      const text = inline(frame.parts.join(''));
      if (!text) continue;
      emit(frame.href ? `[${text}](${frame.href})` : text);
    } else if (tag === 'blockquote') {
      const frame = frames[frames.length - 1];
      if (frame?.kind !== 'quote') continue;
      frames.pop();
      const body = tidy(frame.parts.join(''));
      if (body) emit(`\n\n${body.replace(/^/gm, '> ')}\n\n`);
    } else if (tag === 'td' || tag === 'th') {
      const frame = frames[frames.length - 1];
      if (frame?.kind !== 'cell') continue;
      frames.pop();
      tables[tables.length - 1]?.row?.push(
        inline(tidy(frame.parts.join(''))).replace(/\|/g, '\\|'),
      );
    } else if (tag === 'tr') {
      const table = tables[tables.length - 1];
      if (table?.row?.length) table.rows.push(table.row);
      if (table) table.row = null;
    } else if (tag === 'table') {
      const table = tables.pop();
      if (table?.rows.length) emit(`\n\n${renderTable(table)}\n\n`);
    }
  }
  // An element left unclosed (raw HTML embeds) keeps what followed it.
  for (const frame of frames) root.push(frame.parts.join(''));
  return tidy(root.join(''));
}

function renderTable(table: Table): string {
  const width = Math.max(...table.rows.map((row) => row.length));
  const pad = (row: string[]) =>
    `| ${[...row, ...Array(width - row.length).fill('')].join(' | ')} |`;
  const [first, ...rest] = table.headed
    ? table.rows
    : [Array(width).fill(''), ...table.rows];
  return [pad(first), pad(Array(width).fill('---')), ...rest.map(pad)].join(
    '\n',
  );
}

function metaContent(head: string, name: string): string {
  for (const match of head.matchAll(/<meta\b([^>]*)>/gi)) {
    const attributes = parseAttributes(match[1]);
    if ((attributes.name ?? '').toLowerCase() === name)
      return attributes.content ?? '';
  }
  return '';
}

export function isNoindex(html: string, robotsHeader: string | null): boolean {
  // Next streams metadata into <body> on dynamic routes, so the whole
  // document is read.
  return [
    robotsHeader ?? '',
    metaContent(html, 'robots'),
    metaContent(html, 'googlebot'),
  ].some((value) => /\bnoindex\b|\bnone\b/i.test(value));
}

// The whole document as markdown: its title and description first, then the
// content of <main>, or of <body> without its header, footer and nav.
export function documentToMarkdown(html: string, pageUrl: string): string {
  const head = html.split(/<body\b/i)[0];
  // A <title> inside an <svg> is not the page's, so the head is read first.
  const titleMatch =
    /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head) ??
    /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(
      html.replace(/<svg\b[\s\S]*?<\/svg>/gi, ''),
    );
  const title = inline(decodeEntities(titleMatch?.[1] ?? ''));
  const description = inline(
    metaContent(head, 'description') || metaContent(html, 'description'),
  );
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(html);
  const bodyMatch = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(html);
  const body = main
    ? htmlToMarkdown(main[1], pageUrl, false)
    : htmlToMarkdown(bodyMatch?.[1] ?? html, pageUrl, true);
  const top = [
    title && `# ${title}`,
    description && `> ${description}`,
    `Source: ${pageUrl}`,
  ].filter(Boolean);
  return `${[...top, body].filter(Boolean).join('\n\n')}\n`;
}

// The site path a markdown request is for, or null when it names no page. The
// `.md` rewrite strips the suffix; `index` is the home page.
function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function pagePath(segments: string[]): string | null {
  const parts = [...segments];
  if (parts.length)
    parts[parts.length - 1] = parts[parts.length - 1].replace(/\.md$/i, '');
  if (parts.length && parts[parts.length - 1] === 'index') parts.pop();
  if (
    parts.some(
      (part) => !part || part === '.' || part === '..' || /[\\/]/.test(part),
    ) ||
    parts[0] === 'api' ||
    parts[0]?.startsWith('_next')
  ) {
    return null;
  }
  return `/${parts.map((part) => encodeURIComponent(decoded(part))).join('/')}`;
}

export function markdownPath(path: string): string {
  return path === '/' ? '/index.md' : `${path.replace(/\/+$/, '')}.md`;
}

export function plain(status: number, message: string): Response {
  return new Response(`${message}\n`, { status, headers: MARKDOWN_HEADERS });
}
