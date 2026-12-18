// Contract for the visitor tags on a published site's analytics events: the
// middleware's verdict cookie (middleware.ts) reaches the analytics SDK
// (packages/kite-analytics/kite-analytics.js), which registers it on every
// event; an ordinary browser is `unknown`, never a person; signs of
// automation make it `automation` (declared, or suspected when only weak
// signals add up); an agent-tool call makes it a browser agent; and an AI
// assistant's link changes where a visitor came from, not what it is.
//
// Runs the SDK source this repo publishes against a stub page, the same way
// as nextjs-template's kite-analytics-*.test.ts. A site serves the SDK version
// its lockfile resolved, which trails this source until the dependency bump.
//
// Run locally: pnpm exec tsx src/lib/agent-visitors/visitor-tags.test.ts

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NextRequest, type NextFetchEvent } from 'next/server';
import middleware from '../../../middleware';

const SDK_SOURCE = fs.readFileSync(
  path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../../packages/kite-analytics/kite-analytics.js',
  ),
  'utf8',
);

const CHROME =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';
const CHROME_UA_DATA = { brands: [{ brand: 'Chromium' }], mobile: false };
const VISITOR_KEYS = [
  'visitor_type',
  'agent_name',
  'agent_vendor',
  'detection_method',
  'agent_confidence',
  'visitor_verdict_source',
  'automation_signals',
];

/** The cookie the middleware sets for a page load, as document.cookie shows it. */
async function cookieFor(userAgent: string): Promise<string> {
  const response = await middleware(
    new NextRequest('https://fernhill.test/pricing', {
      headers: { 'user-agent': userAgent },
    }),
    { waitUntil: () => undefined } as unknown as NextFetchEvent,
  );
  return (response.headers.get('set-cookie') ?? '').split(';')[0];
}

type Listener = (event: Record<string, unknown>) => void;

type Page = {
  cookie?: string;
  navigator?: Record<string, unknown>;
  referrer?: string;
  globals?: Record<string, unknown>;
  /** Super properties posthog-js kept from an earlier page. */
  persisted?: Record<string, unknown>;
};

/** Boots the SDK on a stub page; returns the PostHog super properties it left. */
function boot(page: Page = {}) {
  const registered: Record<string, unknown> = { ...page.persisted };
  const captured: { event: string; props: Record<string, unknown> }[] = [];
  const windowListeners: Record<string, Listener[]> = {};
  const win: Record<string, unknown> = {
    __KITE_ENV__: { posthogToken: 'phc_test', websiteId: 'site-1' },
    __KITE_PH__: {
      capture(event: string, props: Record<string, unknown>) {
        // What PostHog sends: the event's own properties over the super ones.
        captured.push({ event, props: { ...registered, ...props } });
      },
      register(props: Record<string, unknown>) {
        Object.assign(registered, props);
      },
      unregister(key: string) {
        delete registered[key];
      },
    },
    navigator: {
      userAgent: CHROME,
      userAgentData: CHROME_UA_DATA,
      plugins: { length: 5 },
      languages: ['en-GB'],
      webdriver: false,
      ...page.navigator,
    },
    console,
    innerWidth: 1280,
    outerWidth: 1280,
    outerHeight: 800,
    isSecureContext: true,
    scrollY: 0,
    localStorage: { getItem: () => null, setItem: () => undefined },
    sessionStorage: { getItem: () => null, setItem: () => undefined },
    addEventListener(type: string, fn: Listener) {
      (windowListeners[type] ??= []).push(fn);
    },
    ...page.globals,
  };
  const location = {
    pathname: '/pricing',
    search: '',
    host: 'fernhill.test',
    href: 'https://fernhill.test/pricing',
  };
  win.location = location;
  const document: Record<string, unknown> = {
    readyState: 'complete',
    referrer: page.referrer ?? '',
    cookie: page.cookie ?? '',
    visibilityState: 'visible',
    documentElement: { scrollHeight: 0 },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => undefined,
  };
  const run = new Function(
    'window',
    'document',
    'location',
    'history',
    'navigator',
    SDK_SOURCE,
  ) as (...args: unknown[]) => void;
  run(
    win,
    document,
    location,
    { pushState() {}, replaceState() {} },
    win.navigator,
  );
  const dispatch = (type: string, event: Record<string, unknown>) => {
    for (const fn of windowListeners[type] ?? []) fn(event);
  };
  return { registered, captured, win, dispatch, document };
}

const visitorOf = (registered: Record<string, unknown>) =>
  Object.fromEntries(
    VISITOR_KEYS.filter((key) => key in registered).map((key) => [
      key,
      registered[key],
    ]),
  );

test('an ordinary browser is unknown, on every event', () => {
  const { registered, captured } = boot();
  assert.deepEqual(visitorOf(registered), { visitor_type: 'unknown' });
  const view = captured.find((c) => c.event === 'page_viewed');
  assert.equal(view?.props.visitor_type, 'unknown');
});

test('the middleware verdict reaches every event', async () => {
  const cookie = await cookieFor(
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-Agent/1.0) Chrome/154.0.0.0 Safari/537.36',
  );
  const { registered } = boot({ cookie: `ph_x=1; ${cookie}` });
  assert.deepEqual(visitorOf(registered), {
    visitor_type: 'browser_agent',
    agent_name: 'Claude browser agent',
    agent_vendor: 'Anthropic',
    detection_method: 'user_agent',
    agent_confidence: 'declared',
    visitor_verdict_source: 'server',
  });
  const crawler = await cookieFor(
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; HubSpot Crawler; +https://www.hubspot.com) Chrome/131.0.0.0 Safari/537.36',
  );
  assert.equal(boot({ cookie: crawler }).registered.visitor_type, 'crawler');
});

test('a tampered or unknown verdict cookie is ignored', () => {
  for (const value of [
    '["unknown","x","y","user_agent","verified"]',
    '["browser_agent","x","y","client_signals","verified"]',
    '["browser_agent","x","y","user_agent"]',
    'not json',
  ]) {
    const { registered } = boot({
      cookie: `kite_visitor=${encodeURIComponent(value)}`,
    });
    assert.equal(registered.visitor_type, 'unknown', value);
  }
});

test('a browser that declares automation is automation', () => {
  const { registered } = boot({ navigator: { webdriver: true } });
  assert.deepEqual(visitorOf(registered), {
    visitor_type: 'automation',
    agent_name: 'WebDriver browser',
    agent_vendor: 'unknown',
    detection_method: 'client_signals',
    agent_confidence: 'declared',
    visitor_verdict_source: 'browser',
  });
});

test('weak signals are listed, and only enough of them make it likely automated', () => {
  // Chrome set to download PDFs lists no plugins: a person, not a bot.
  const one = boot({ navigator: { plugins: { length: 0 } } }).registered;
  assert.deepEqual(visitorOf(one), {
    visitor_type: 'unknown',
    automation_signals: 'no_plugins',
  });
  const several = boot({
    navigator: {
      plugins: { length: 0 },
      languages: [],
      userAgentData: undefined,
    },
  }).registered;
  assert.equal(several.visitor_type, 'automation');
  assert.equal(several.agent_confidence, 'suspected');
  assert.equal(
    several.automation_signals,
    'no_plugins,no_languages,missing_ua_data',
  );
  const tool = boot({ globals: { __playwright__binding__: {} } }).registered;
  assert.equal(tool.agent_confidence, 'suspected');
});

test('synthetic pointer input makes an unknown visitor likely automated', () => {
  const { registered, dispatch } = boot();
  dispatch('mousedown', { isTrusted: true });
  assert.equal(registered.visitor_type, 'unknown');
  dispatch('mousedown', { isTrusted: false });
  assert.equal(registered.visitor_type, 'automation');
  assert.equal(registered.automation_signals, 'untrusted_pointer');
});

test('a person with a password manager or a still mouse stays unknown', () => {
  // Password managers fill forms with synthetic key presses.
  const filled = boot();
  filled.dispatch('keydown', { isTrusted: false });
  filled.dispatch('click', {
    isTrusted: true,
    detail: 1,
    pointerType: 'mouse',
  });
  assert.equal(filled.registered.visitor_type, 'unknown');
  assert.equal(
    filled.registered.automation_signals,
    'untrusted_key,click_without_mouse_path',
  );
  // Chrome set to download PDFs, clicking without moving the mouse first.
  const pdf = boot({ navigator: { plugins: { length: 0 } } });
  pdf.dispatch('click', { isTrusted: true, detail: 1, pointerType: 'mouse' });
  assert.equal(pdf.registered.visitor_type, 'unknown');
  // A real person's click after moving the mouse adds nothing.
  const person = boot();
  for (let i = 0; i < 5; i++) person.dispatch('mousemove', {});
  person.dispatch('click', {
    isTrusted: true,
    detail: 1,
    pointerType: 'mouse',
  });
  assert.deepEqual(visitorOf(person.registered), { visitor_type: 'unknown' });
});

test('an agent-tool call makes the visitor a browser agent', () => {
  const { registered, win } = boot();
  (win.__kite as { agentToolCalled: (tool: string) => void }).agentToolCalled(
    'send_message',
  );
  assert.equal(registered.visitor_type, 'browser_agent');
  assert.equal(registered.detection_method, 'webmcp');
  assert.equal(registered.agent_confidence, 'declared');
});

const field = (tagName: string, type = '') => ({ tagName, type });

test("an agent's form fill makes it a browser agent, and its booking an agent's", () => {
  // What Claude in Chrome's form-fill tool fires, measured on a live site:
  // a trusted focus, then untrusted input and change with no key press.
  const { registered, captured, dispatch, win, document } = boot();
  const guests = field('SELECT', 'select-one');
  const name = field('INPUT', 'text');
  for (const target of [guests, name]) {
    document.activeElement = target;
    dispatch('focus', { isTrusted: true, target });
    dispatch('input', { isTrusted: false, target });
    dispatch('change', { isTrusted: false, target });
  }
  dispatch('click', { isTrusted: true, detail: 1, pointerType: 'mouse' });
  dispatch('submit', { isTrusted: true });
  assert.deepEqual(visitorOf(registered), {
    visitor_type: 'browser_agent',
    agent_name: 'Browser agent',
    agent_vendor: 'unknown',
    detection_method: 'client_signals',
    agent_confidence: 'suspected',
    visitor_verdict_source: 'browser',
    automation_signals:
      'programmatic_fill,programmatic_fill_choice,click_without_mouse_path',
  });
  (win.__kite as { conversion: (goal: string) => void }).conversion('booking');
  const goal = captured.find((c) => c.event === 'booking_completed');
  assert.equal(goal?.props.is_conversion, true);
  assert.equal(goal?.props.visitor_type, 'browser_agent');
  // A form that records its conversion server-side reads the same tags.
  assert.equal(
    (win.__kite as { visitor: () => Record<string, unknown> }).visitor()
      .visitor_type,
    'browser_agent',
  );
});

test('password managers and date pickers filling fields leave a person unknown', () => {
  // A password manager that simulates typing on each field it fills.
  const typedFill = boot();
  const email = field('INPUT', 'email');
  typedFill.dispatch('keydown', { isTrusted: false, target: email });
  typedFill.dispatch('input', { isTrusted: false, target: email });
  assert.equal(typedFill.registered.automation_signals, 'untrusted_key');
  // One that sets name, country and email at once without key presses (the
  // focused field among them), then the person sends the form.
  const silentFill = boot();
  silentFill.document.activeElement = email;
  for (const target of [field('INPUT', 'text'), field('SELECT'), email])
    silentFill.dispatch('input', { isTrusted: false, target });
  silentFill.dispatch('click', {
    isTrusted: true,
    detail: 1,
    pointerType: 'mouse',
  });
  silentFill.dispatch('submit', { isTrusted: true });
  assert.deepEqual(visitorOf(silentFill.registered), {
    visitor_type: 'unknown',
    automation_signals: 'click_without_mouse_path',
  });
  // A date picker setting its field when the person clicks a day.
  const picker = boot();
  const day = field('INPUT', 'date');
  picker.document.activeElement = day;
  for (let i = 0; i < 2; i++) {
    picker.dispatch('pointerdown', { isTrusted: true });
    picker.dispatch('change', { isTrusted: false, target: day });
  }
  assert.deepEqual(visitorOf(picker.registered), { visitor_type: 'unknown' });
});

test('likely automation that fills a form by script is a browser agent', () => {
  const { registered, dispatch, document } = boot({
    navigator: { languages: [] },
  });
  dispatch('click', { isTrusted: true, detail: 1, pointerType: 'mouse' });
  assert.equal(registered.visitor_type, 'automation');
  for (const target of [field('INPUT', 'text'), field('INPUT', 'email')]) {
    document.activeElement = target;
    dispatch('input', { isTrusted: false, target });
  }
  assert.equal(registered.visitor_type, 'browser_agent');
  assert.equal(registered.agent_confidence, 'suspected');
});

test("a weak browser signal never replaces the middleware's verdict", () => {
  // A script reading llms.txt: automation / suspected, from the server.
  const cookie = `kite_visitor=${encodeURIComponent(
    '["automation","curl","unknown","agent_file_request","suspected"]',
  )}`;
  const { registered, dispatch } = boot({ cookie });
  dispatch('click', { isTrusted: true, detail: 1, pointerType: 'mouse' });
  assert.equal(registered.visitor_type, 'automation');
  assert.equal(registered.agent_name, 'curl');
  assert.equal(registered.visitor_verdict_source, 'server');
});

test('a booking made after an agent-tool call is a browser agent booking', () => {
  const { captured, win } = boot();
  const kite = win.__kite as {
    agentToolCalled: (tool: string) => void;
    conversion: (goal: string) => void;
  };
  kite.agentToolCalled('request_booking');
  kite.conversion('booking');
  const goal = captured.find((c) => c.event === 'booking_completed');
  assert.equal(goal?.props.visitor_type, 'browser_agent');
  assert.equal(goal?.props.detection_method, 'webmcp');
});

test('an AI assistant link changes the source, not the visitor type', () => {
  const { registered } = boot({ referrer: 'https://chatgpt.com/' });
  assert.equal(registered.traffic_source, 'ai_assistant');
  assert.equal(registered.visitor_type, 'unknown');
});

test('a verdict from an earlier page never mixes with this one', () => {
  // As if posthog-js had persisted an earlier page's verdict.
  const { registered } = boot({
    persisted: {
      visitor_type: 'automation',
      agent_name: 'Automated browser',
      agent_confidence: 'suspected',
      automation_signals: 'untrusted_input',
    },
  });
  assert.deepEqual(visitorOf(registered), { visitor_type: 'unknown' });
});
