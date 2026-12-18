// Plain text of CMS content for agents: every block and item field a visitor
// reads, whatever the block type, so a generated block (a menu, a room list)
// reaches agents without code of its own.

// Links, media, ids, layout settings and the settings that pick what a
// list block shows (collectionList, relatedItems, audioEmbed): nothing a
// visitor reads as text.
const SKIP =
  /^(id|_.*|blockType|blockName|slug|parent|proposed|seo|noindex|canonicalUrl|status|createdAt|updatedAt|width|height|measuredUrl|limit|url|href|alt|collection|filterByTag|showTagFilter|sortBy|fromSlug|provider|.*(Url|Href|Id|Ids|Alt))$|^(variant|layout|style|theme|align|alignment|position|tone|side|color|colour|background|icon|mode|orientation|columns)$|.(Variant|Layout|Style|Theme|Align|Alignment|Position|Tone|Side|Color|Colour|Background|Icon|Mode|Orientation|Columns)$/;

const LEADS = new Set(['heading', 'title']);

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();

type Lexical = { root: { children?: unknown[] } };
const isLexical = (value: object): value is Lexical =>
  'root' in value && typeof value.root === 'object' && value.root !== null;

function inlineText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  if ('text' in node && typeof node.text === 'string') return node.text;
  if ('type' in node && node.type === 'linebreak') return ' ';
  return 'children' in node && Array.isArray(node.children)
    ? node.children.map(inlineText).join('')
    : '';
}

function lexicalLines(nodes: unknown[] = []): string[] {
  return nodes.flatMap((node) => {
    if (!node || typeof node !== 'object') return [];
    const type = 'type' in node ? node.type : undefined;
    if (type === 'list' && 'children' in node && Array.isArray(node.children))
      return node.children
        .map((item) => clean(inlineText(item)))
        .filter(Boolean)
        .map((item) => `- ${item}`);
    const text = clean(inlineText(node));
    if (!text) return [];
    return type === 'heading' ? [`#### ${text}`] : [text];
  });
}

const isRow = (item: unknown) =>
  !!item &&
  typeof item === 'object' &&
  Object.entries(item).every(
    ([name, field]) =>
      SKIP.test(name) || typeof field !== 'object' || field === null,
  );

/** The lines a visitor reads in one block, item or field value. */
export function contentLines(value: unknown, key = ''): string[] {
  if (typeof value === 'string') {
    const text = clean(value);
    if (!text) return [];
    return LEADS.has(key) ? [`### ${text}`] : [text];
  }
  if (typeof value === 'number')
    return key ? [`${key}: ${value}`] : [String(value)];
  if (Array.isArray(value))
    return value.flatMap((item) => {
      const lines = contentLines(item);
      // A row of plain fields (a dish and its price, a room and its rate)
      // stays one line, so its parts read together.
      const row = lines.map((line) => line.replace(/^#+ /, '')).join(' — ');
      return isRow(item) && row ? [`- ${row}`] : lines;
    });
  if (!value || typeof value !== 'object') return [];
  if (isLexical(value)) return lexicalLines(value.root.children);
  // The stored field order is the schema's, so the heading leads only when
  // it is put first.
  const fields = Object.entries(value).sort(
    ([a], [b]) => Number(LEADS.has(b)) - Number(LEADS.has(a)),
  );
  return fields.flatMap(([name, field]) =>
    SKIP.test(name) ? [] : contentLines(field, name),
  );
}

/** A page's text: its blocks in order, each kept apart from the next. */
export const pageText = (layout: unknown): string[] =>
  Array.isArray(layout)
    ? layout.flatMap((block) => {
        const lines = contentLines(block);
        return lines.length ? [...lines, ''] : [];
      })
    : [];
