// Contract for llms-full.txt's text (payload/site-text.ts): what a visitor
// reads in a block reaches agents, whatever the block type, including a
// generated block the template has never seen; links, media and ids do not.
//
// Run locally: pnpm exec tsx src/payload/site-text.test.ts

import { lexicalDoc } from './lexical';
import { pageText } from './site-text';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok  ${name}`);
  } else {
    failures++;
    console.error(`  FAIL ${name}${detail ? `\n        ${detail}` : ''}`);
  }
}

const layout = [
  {
    id: 'a1',
    blockType: 'menuBoard',
    eyebrow: 'Tonight',
    sections: [
      {
        id: 's1',
        title: 'Small plates',
        items: [
          {
            id: 'i1',
            name: 'Charred leeks',
            price: '₹340',
            imageUrl: 'https://cdn.test/leeks.jpg',
          },
          {
            id: 'i2',
            name: 'Lamb ribs',
            price: 520,
            kids: 'Half portion $9',
            milestone: 'Since 2009',
          },
        ],
      },
    ],
    heading: 'Dinner menu',
    imageAlt: 'A plate of leeks',
  },
  {
    id: 'a2',
    blockType: 'richText',
    content: lexicalDoc('Deluxe room: king bed, city view, ₹7,500 a night.'),
  },
  {
    id: 'a3',
    blockType: 'cta',
    heading: 'Book',
    buttonHref: '/book',
    imagePosition: 'left',
    tone: 'muted',
  },
];

const text = pageText(layout).join('\n');
check(
  'a block heading leads its block, wherever the schema puts it',
  text.startsWith('### Dinner menu\nTonight'),
  text,
);
check(
  'fields that only end like a setting stay',
  text.includes('Half portion $9') && text.includes('Since 2009'),
  text,
);
check(
  'a dish and its price read on one line',
  /- Charred leeks — ₹340/.test(text) &&
    text.includes('Lamb ribs') &&
    text.includes('520'),
  text,
);
check(
  'rich text reaches agents',
  text.includes('Deluxe room: king bed, city view, ₹7,500 a night.'),
  text,
);
check(
  'links, media and ids stay out',
  !text.includes('cdn.test') &&
    !text.includes('A plate of leeks') &&
    !text.includes('/book') &&
    !text.includes('menuBoard') &&
    !text.includes('i1') &&
    !/\b(left|muted)\b/.test(text),
  text,
);

// List blocks pick what they show by settings; only their headings are text.
const lists = pageText([
  {
    blockType: 'collectionList',
    heading: 'Our rooms',
    collection: 'rooms',
    filterByTag: 'suites',
    showTagFilter: true,
    sortBy: 'newest',
    limit: 6,
  },
  {
    blockType: 'relatedItems',
    heading: 'You may also like',
    collection: 'rooms',
    fromSlug: 'river-suite',
  },
  {
    blockType: 'audioEmbed',
    heading: 'Listen',
    provider: 'spotify',
    embedUrl: 'https://open.spotify.test/x',
    caption: 'Our playlist',
  },
]).join('\n');
check(
  'list and embed settings stay out; their headings and captions stay in',
  lists.includes('Our rooms') &&
    lists.includes('You may also like') &&
    lists.includes('Our playlist') &&
    !/\b(rooms|suites|newest|river-suite|spotify)\b/.test(
      lists.replace('Our rooms', ''),
    ),
  lists,
);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll site text checks passed');
