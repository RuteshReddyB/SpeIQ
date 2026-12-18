// The public site's stylesheet, imported as an ordinary stylesheet: what
// development hot-reloads, and what a production build ships when it could not
// compile the sheet itself. A build that did compile it serves
// site-stylesheet.inline.tsx in place of this file (site-stylesheet.mjs).
import '../globals.css';
import '@/components/scroll-reveal.css';

export default function SiteStylesheet() {
  return null;
}
