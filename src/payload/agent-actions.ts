import type { AgentAction } from '../lib/kite-agent/agent-actions';

// What an agent can do on this site beyond sending a message. poppy.json,
// openapi.json and llms.txt list each one. The template ships it empty and
// never replaces a site's copy.
//
// List each action the way the site handles it, in one way:
// `api` when the site's server does the work (its route runs the same code as
// the page), `script` when it cannot (a Playwright script under
// `public/agent/`). A booking, order or reservation the site cannot perform,
// which its form emails to the business, is a `request` (one per kind of
// request): agents send it as a request the business confirms by reply. A
// site that performs the action lists it as `api` or `script` and no request
// for it. The types say what each needs.
//
//   export const agentActions: AgentAction[] = [
//     {
//       kind: 'api',
//       name: 'search_rooms',
//       summary: 'Rooms and rates for a stay',
//       method: 'GET',
//       path: '/api/v1/rooms/search',
//       parameters: [
//         { name: 'checkIn', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
//         { name: 'checkOut', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
//       ],
//       responses: { '200': 'Rooms, each with its rates and total', '400': 'Bad dates' },
//     },
//   ];
export const agentActions: AgentAction[] = [];
