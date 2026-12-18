import { SEND_MESSAGE_ENDPOINT } from './contact-submit';
import {
  type AgentAction,
  actionPaths,
  actionSummary,
  httpActions,
  scriptEntries,
} from './agent-actions';

export const OPENAPI_PATH = '/openapi.json';
export const LLMS_FULL_PATH = '/llms-full.txt';

// Poppy (Personal Agent Protocol 1.0) discovery: the site has no sign-in, so
// agents use it signed out, through its pages, the API below and any scripts
// the site lists.
export function poppyDocument(
  brand: string,
  origin: string,
  actions: readonly AgentAction[] = [],
) {
  const scripts = scriptEntries(actions, origin);
  const apiActions = httpActions(actions).map(actionSummary);
  return {
    protocol_version: '1.0',
    organization: { name: brand, domain: new URL(origin).host },
    web: {},
    apis: [
      {
        type: 'openapi',
        url: `${origin}${OPENAPI_PATH}`,
        description: apiActions.length
          ? `Read the text of ${brand}'s pages, email ${brand} a message, and: ${apiActions.join('; ')}.`
          : `Read the text of ${brand}'s pages and email ${brand} a message or request. A request is not a booking.`,
      },
    ],
    ...(scripts.length ? { 'x-agent-scripts': scripts } : {}),
  };
}

// A site's action and a built-in at the same path share it, one method each; on
// the same method the built-in wins.
function mergePaths<B extends Record<string, Record<string, object>>>(
  actions: Record<string, Record<string, object>>,
  builtIn: B,
): B & Record<string, Record<string, object>> {
  const paths: Record<string, Record<string, object>> = { ...actions };
  for (const [path, ops] of Object.entries(builtIn)) {
    paths[path] = { ...paths[path], ...ops };
  }
  return paths as B & Record<string, Record<string, object>>;
}

export function openApiDocument(
  brand: string,
  origin: string,
  actions: readonly AgentAction[] = [],
) {
  const text = (description: string) => ({
    description,
    content: { 'text/plain': { schema: { type: 'string' } } },
  });
  return {
    openapi: '3.1.0',
    info: {
      title: `${brand} site API`,
      version: '1.0',
      description: httpActions(actions).length
        ? `What ${brand}'s site says, how to send ${brand} a message, and what else an agent can do on the site. Actions marked x-consequential need the person's yes on their terms first.`
        : `What ${brand}'s site says, and the one way to send ${brand} a request.`,
    },
    servers: [{ url: origin }],
    paths: mergePaths(actionPaths(actions), {
      [LLMS_FULL_PATH]: {
        get: {
          operationId: 'get_site_text',
          summary: `The text of the site's pages. On a large site, the main pages and a link to each section's own file of text. Collection entries are linked from llms.txt, not included`,
          responses: {
            '200': text(
              "The text of the site's pages, or of its main pages with a link to each section's file.",
            ),
          },
        },
      },
      '/llms.txt': {
        get: {
          operationId: 'get_site_index',
          summary: 'Summary, contact details, how to act, and the page index',
          responses: { '200': text('The llms.txt index.') },
        },
      },
      [SEND_MESSAGE_ENDPOINT]: {
        post: {
          operationId: 'send_message',
          summary: `Email ${brand} a message or request`,
          description: `Reaches ${brand} by email at once, with no confirmation step; they reply to the email given. Use it for questions, and for quote, appointment or reservation requests that ${brand} confirms by reply. It books nothing, so where the site lists an action for a booking, order or request, use that action. Send each request once.`,
          'x-consequential': true,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['email', 'message'],
                  properties: {
                    email: {
                      type: 'string',
                      format: 'email',
                      description: 'Where the business replies',
                    },
                    message: {
                      type: 'string',
                      description: 'The message itself',
                    },
                    name: { type: 'string', description: "The sender's name" },
                    phone: {
                      type: 'string',
                      description: 'Phone number for a call back',
                    },
                    subject: {
                      type: 'string',
                      description: 'Short subject line',
                    },
                    details: {
                      type: 'object',
                      description:
                        'Specifics as text values, e.g. {"date": "2026-12-04", "time": "19:30", "party_size": "4"}',
                      additionalProperties: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'Sent',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { ok: { const: true } },
                  },
                },
              },
            },
            '400': {
              description:
                'Missing or invalid email or message; the error says which',
            },
            '429': {
              description:
                'Too many messages for now; wait before sending again',
            },
          },
        },
      },
    }),
  };
}
