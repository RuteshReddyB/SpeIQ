// OpenAI's Measurement Pixel loader for the team's own ChatGPT Ads account, and
// the three conversions Kite sends it. Kept in the template, like the LinkedIn
// loader, so it ships without a package publish.
//
// The sign-up, lead and purchase events ride the `kite:goal` DOM event the
// Kite analytics SDK (>= 1.4.0) dispatches whenever a site goal is reached, so
// the pixel counts the goals analytics counts, including a contact form the
// platform recorded server-side. A site with no Kite analytics, or on an older
// SDK, still carries the base pixel and sends no events.
//
// Each goal also goes to the site's own server (`RELAY_PATH`), which hands it to Kite to
// send through OpenAI's Conversions API, so a conversion survives a visitor whose browser
// blocks the pixel. The browser mints the event id and gives the same one to the pixel and
// the relay: OpenAI counts an event once per (pixel, event name, id). Consent gates both.
//
// Behaviour contract: chatgpt-ads-pixel.test.ts beside this file. Both Next.js
// templates carry this file byte for byte, locked by
// backend/tests/test_template_assets/test_chatgpt_ads_pixel_contract.py.

// The route template-backend (>= 1.5.0) serves; a site on an older one answers 404 and
// keeps the pixel alone.
const RELAY_PATH = '/api/v1/kite-platform/chatgpt-ads/conversion';

// OpenAI's own pixel id grammar. The id is inlined into a script, so nothing
// else may reach it.
const PIXEL_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

// Closed on purpose: only OpenAI's standard events, which can be optimised on.
// A goal with no entry (newsletter subscribe, download, donate, other) sends
// nothing rather than a custom event. [OpenAI event, its data shape].
const EVENT_FOR_GOAL: Record<string, [string, string]> = {
  signup: ['registration_completed', 'customer_action'],
  purchase: ['order_created', 'contents'],
  lead: ['lead_created', 'customer_action'],
  inquiry: ['lead_created', 'customer_action'],
  contact: ['lead_created', 'customer_action'],
  quote: ['lead_created', 'customer_action'],
  booking: ['lead_created', 'customer_action'],
};

/** The loader for a pixel id, or null for any value OpenAI would not have issued. */
export function chatGptAdsPixelScript(
  pixelId: string | undefined,
): string | null {
  if (!pixelId || !PIXEL_ID_PATTERN.test(pixelId)) {
    return null;
  }
  return (
    // Scoped, so the page gains no globals beyond OpenAI's own `oaiq`.
    // Nothing is fetched from OpenAI for a visitor who denied consent: the SDK loads
    // on the first goal after consent is granted. `kite_consent=denied` is the
    // sitewide authority; an unreadable cookie jar fails closed.
    '(function(w,d){var on=false;' +
    'function granted(){try{return!d.cookie.split(";").some(function(p){' +
    'return p.replace(/^\\s+/,"")==="kite_consent=denied"})}catch(e){return false}}' +
    // OpenAI's own first-party cookies (the pixel's click and browser references).
    'function cookie(n){try{var m=d.cookie.split(";").map(function(p){' +
    'return p.replace(/^\\s+/,"")}).filter(function(p){return p.indexOf(n+"=")===0})[0];' +
    'return m?decodeURIComponent(m.slice(n.length+1)):undefined}catch(e){return undefined}}' +
    // A UUID where the browser has one; the fallback still fits the id grammar OpenAI and Kite accept.
    'function newId(){try{return w.crypto.randomUUID()}catch(e){' +
    'return"k"+Date.now().toString(36)+Math.random().toString(36).slice(2,12)}}' +
    'function relay(g,i){try{w.fetch(' +
    `${JSON.stringify(RELAY_PATH)},` +
    '{method:"POST",keepalive:true,headers:{"content-type":"application/json"},' +
    'body:JSON.stringify({goal_type:g,event_id:i,' +
    'source_url:w.location.origin+w.location.pathname,' +
    'oppref:cookie("__oppref"),obref:cookie("__obref")})}).catch(function(){})}catch(e){}}' +
    'function start(){if(on)return;on=true;' +
    '(function(s,u){if(w.oaiq)return;var q=function(){q.q.push(arguments)};' +
    'q.q=[];w.oaiq=q;var j=d.createElement(s);j.async=true;j.src=u;' +
    'var f=d.getElementsByTagName(s)[0];f.parentNode.insertBefore(j,f)})' +
    '("script","https://bzrcdn.openai.com/sdk/oaiq.min.js");' +
    `w.oaiq("init",{pixelId:${JSON.stringify(pixelId)}})}` +
    `var events=${JSON.stringify(EVENT_FOR_GOAL)};` +
    'if(granted())start();' +
    'w.addEventListener("kite:goal",function(e){' +
    'var g=e&&e.detail&&e.detail.goal_type;' +
    'var m=Object.prototype.hasOwnProperty.call(events,g)?events[g]:null;if(!m)return;' +
    'if(!granted()){if(w.oaiq)w.oaiq("consent",false);return}' +
    'start();w.oaiq("consent",true);var i=newId();' +
    'w.oaiq("measure",m[0],{type:m[1]},{event_id:i});relay(g,i)})' +
    '})(window,document);'
  );
}
