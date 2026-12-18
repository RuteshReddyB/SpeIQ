// The seed's markdown conversion lives beside it in `scripts/`, which the
// platform copies into sites made from every template version. Re-exported
// for code that reads it from here.
export {
  isolateMarkdownImages,
  markdownDoc,
  markdownEditorConfig,
} from '../../scripts/markdown-lexical';
// The admin's client components import the block schemas, which use
// `lexicalDoc`; it lives apart so they never bundle the converter's Node-only
// imports.
export { lexicalDoc } from './lexicalDoc';
