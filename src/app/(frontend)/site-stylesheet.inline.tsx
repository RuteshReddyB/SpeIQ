// The public site's stylesheet as a plain <style>, compiled by next.config.mjs
// (site-stylesheet.mjs), which serves this file in place of
// site-stylesheet.tsx. React leaves a <style> without `href`/`precedence` where
// the layout writes it, after the page's title and description, instead of
// ahead of them as it writes a stylesheet Next inlines.
declare const __KITE_SITE_STYLESHEET__: string;

export default function SiteStylesheet() {
  return (
    <style
      id="site-stylesheet"
      dangerouslySetInnerHTML={{ __html: __KITE_SITE_STYLESHEET__ }}
    />
  );
}
