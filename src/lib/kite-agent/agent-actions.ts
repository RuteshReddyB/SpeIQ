// What an agent can do on the site beyond sending a message, as the site lists
// it in `src/payload/agent-actions.ts`. Each action has one way to do it:
//
// - `api`: a route the site serves, which runs the same server code as the
//   page. It joins openapi.json.
// - `script`: a Playwright script under `public/agent/`, for an action the
//   site's server cannot do itself (a third-party booking engine, a flow that
//   runs only in the browser). Agents download it and run it with Node.
// - `request`: a booking, order or reservation the site cannot perform, sent
//   to the business by email as a request they confirm by reply. It is
//   labelled a request wherever it is listed, so an agent never takes it for
//   the booking itself.
//
// poppy.json, openapi.json and llms.txt are built from the same list, so the
// three never disagree.

import type { ContactMessage } from './contact-submit';

export const AGENT_SCRIPT_DIR = '/agent/';
// Each request action is served at its own path under this one.
export const REQUEST_PATH_PREFIX = '/api/v1/requests/';
const REQUEST_NOTE =
  'a request the business confirms by reply; it books nothing';

type JsonSchema = Record<string, unknown>;

type ActionBase = {
  // Short snake_case id, unique on the site: the OpenAPI operationId, or the
  // script's name.
  name: string;
  // One sentence an agent reads to pick the action.
  summary: string;
  // Changes something the person answers for (a booking, an order, a
  // cancellation). Agents get the person's yes on its terms first.
  consequential?: boolean;
};

export type ApiAgentAction = ActionBase & {
  kind: 'api';
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  // OpenAPI path on this site, e.g. `/api/v1/rooms/search` or
  // `/api/v1/bookings/{confirmation}`.
  path: string;
  // Anything else an agent needs to call it correctly, such as which fields of
  // another action's answer to send.
  description?: string;
  parameters?: {
    name: string;
    in: 'query' | 'path';
    required?: boolean;
    description?: string;
    schema: JsonSchema;
  }[];
  // JSON body schema, for POST and PATCH.
  body?: JsonSchema;
  // Status code to what it means for the agent.
  responses: Record<string, string>;
};

export type ScriptAgentAction = ActionBase & {
  kind: 'script';
  // File name under `public/agent/`, e.g. `book-room.mjs`.
  file: string;
  // What the script needs to run, e.g. `node>=18, playwright`.
  runtime: string;
  // The command for each step, with `{{SITE}}` where the site's address goes,
  // e.g. `{ book: 'node book-room.mjs book --site {{SITE}} --room <room> ...' }`.
  commands: Record<string, string>;
  // What its JSON output means, error codes included.
  output: string;
};

export type RequestAgentAction = ActionBase & {
  kind: 'request';
  // What the business needs to confirm it besides the sender's `email`,
  // `name`, `phone` and `message`, each sent as text, e.g.
  // `{ name: 'checkIn', description: 'Arrival date, YYYY-MM-DD', required: true }`.
  fields: { name: string; description: string; required?: boolean }[];
};

export type AgentAction =
  | ApiAgentAction
  | ScriptAgentAction
  | RequestAgentAction;

export const requestPath = (action: RequestAgentAction) =>
  `${REQUEST_PATH_PREFIX}${action.name}`;

// A field named like a sender field is the sender's, listed once.
const requestFields = (action: RequestAgentAction) =>
  action.fields.filter((f) => !Object.hasOwn(SENDER_FIELDS, f.name));

const requestsOnly = (actions: readonly AgentAction[]) =>
  actions.filter((a): a is RequestAgentAction => a.kind === 'request');

// The actions an agent calls over HTTP, which openapi.json describes.
export const httpActions = (actions: readonly AgentAction[]) =>
  actions.filter((a) => a.kind !== 'script');

// How an action is named to an agent choosing between them.
export const actionSummary = (action: AgentAction) =>
  action.kind === 'request'
    ? `${action.summary.replace(/\.$/, '')} (${REQUEST_NOTE})`
    : action.summary.replace(/\.$/, '');

const SENDER_FIELDS = {
  email: {
    type: 'string',
    format: 'email',
    description: 'Where the business replies',
  },
  name: { type: 'string', description: "The sender's name" },
  phone: { type: 'string', description: 'Phone number for a call back' },
  message: { type: 'string', description: 'Anything else to tell them' },
};

// The email a request action sends, or what is missing from it.
export function requestMessage(
  action: RequestAgentAction,
  input: Record<string, unknown>,
): ContactMessage | { error: string } {
  const value = (key: string) => {
    const raw = input[key];
    return typeof raw === 'string' || typeof raw === 'number'
      ? String(raw).trim()
      : '';
  };
  const missing = requestFields(action)
    .filter((f) => f.required && !value(f.name))
    .map((f) => f.name);
  if (missing.length) return { error: `Missing ${missing.join(', ')}.` };
  const details = Object.fromEntries(
    requestFields(action)
      .filter((f) => value(f.name))
      .map((f) => [f.name, value(f.name)]),
  );
  return {
    email: value('email'),
    name: value('name') || undefined,
    phone: value('phone') || undefined,
    subject: `${action.summary.replace(/\.$/, '')} (a request from the website)`,
    message:
      value('message') ||
      `${action.summary.replace(/\.$/, '')}. Sent from the website as a request: please confirm or decline by replying to this email.`,
    details,
  };
}

const withSite = (command: string, origin: string) =>
  command.replaceAll('{{SITE}}', origin);

export const scriptUrl = (action: ScriptAgentAction, origin: string) =>
  `${origin}${AGENT_SCRIPT_DIR}${action.file}`;

const apiOnly = (actions: readonly AgentAction[]) =>
  actions.filter((a): a is ApiAgentAction => a.kind === 'api');

export const scriptsOnly = (actions: readonly AgentAction[]) =>
  actions.filter((a): a is ScriptAgentAction => a.kind === 'script');

// The OpenAPI path items for the site's API actions.
export function actionPaths(
  actions: readonly AgentAction[],
): Record<string, Record<string, object>> {
  const paths: Record<string, Record<string, object>> = {};
  for (const a of apiOnly(actions)) {
    paths[a.path] ??= {};
    paths[a.path][a.method.toLowerCase()] = {
      operationId: a.name,
      summary: a.summary,
      ...(a.description ? { description: a.description } : {}),
      ...(a.consequential ? { 'x-consequential': true } : {}),
      ...(a.parameters?.length ? { parameters: a.parameters } : {}),
      ...(a.body
        ? {
            requestBody: {
              required: true,
              content: { 'application/json': { schema: a.body } },
            },
          }
        : {}),
      responses: Object.fromEntries(
        Object.entries(a.responses).map(([code, description]) => [
          code,
          { description },
        ]),
      ),
    };
  }
  for (const a of requestsOnly(actions)) {
    paths[requestPath(a)] = {
      post: {
        operationId: a.name,
        summary: actionSummary(a),
        description:
          'Emails the business this request at once. It books, orders or reserves nothing: they confirm or decline by reply to the email given. Send each request once.',
        'x-consequential': true,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: [
                  'email',
                  ...requestFields(a)
                    .filter((f) => f.required)
                    .map((f) => f.name),
                ],
                properties: {
                  ...SENDER_FIELDS,
                  ...Object.fromEntries(
                    requestFields(a).map((f) => [
                      f.name,
                      { type: 'string', description: f.description },
                    ]),
                  ),
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description:
              'Sent as a request. Nothing is booked until the business replies.',
          },
          '400': {
            description: 'A field is missing or invalid; the error says which',
          },
          '429': {
            description: 'Too many messages for now; wait before sending again',
          },
        },
      },
    };
  }
  return paths;
}

// Poppy has no field for a script, so scripts go under an `x-` key that
// carries everything needed to run one.
export function scriptEntries(actions: readonly AgentAction[], origin: string) {
  return scriptsOnly(actions).map((a) => ({
    name: a.name,
    summary: a.summary,
    url: scriptUrl(a, origin),
    runtime: a.runtime,
    commands: Object.fromEntries(
      Object.entries(a.commands).map(([step, command]) => [
        step,
        withSite(command, origin),
      ]),
    ),
    output: a.output,
    ...(a.consequential ? { consequential: true } : {}),
    instructions: `${origin}/llms.txt`,
  }));
}

// One llms.txt line per action, naming its one way.
export function actionLines(
  actions: readonly AgentAction[],
  origin: string,
): string[] {
  return actions.map((a) => {
    const ask =
      a.consequential || a.kind === 'request'
        ? ' Show the person its terms and get their yes before you do it.'
        : '';
    if (a.kind === 'request') {
      const fields = requestFields(a)
        .map(
          (f) =>
            `\`${f.name}\`${f.required ? ' (required)' : ''}: ${f.description}`,
        )
        .join('; ');
      return `- ${a.summary.replace(/\.$/, '')}, as ${REQUEST_NOTE}: \`POST ${origin}${requestPath(a)}\` (\`${a.name}\` in the OpenAPI description) with JSON \`email\` (required, where the reply goes), \`name\`, \`phone\`, \`message\`${fields ? `, and ${fields}` : ''}. Tell the person it is a request until the business confirms, and send it once.${ask}`;
    }
    if (a.kind === 'api') {
      return `- ${a.summary}: \`${a.method} ${origin}${a.path}\` (\`${a.name}\` in the OpenAPI description).${ask}`;
    }
    const steps = Object.entries(a.commands)
      .map(([step, command]) => `${step}: \`${withSite(command, origin)}\``)
      .join('; ');
    return `- ${a.summary}: run the script ${scriptUrl(a, origin)} (needs ${a.runtime}; download it with \`curl -fsSO ${scriptUrl(a, origin)}\` and read it first). ${steps}. ${a.output}${ask}`;
  });
}
