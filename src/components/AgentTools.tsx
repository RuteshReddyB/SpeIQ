'use client';

import { useEffect } from 'react';
import { LLMS_FULL_PATH } from '@/lib/kite-agent/agent-discovery';
import {
  SEND_MESSAGE_ENDPOINT,
  contactError,
  contactMessageFrom,
  sendContactMessage,
} from '@/lib/kite-agent/contact-submit';

export type AgentSiteInfo = {
  brandName: string;
};

type AgentTool = {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; consequentialHint?: boolean };
  execute: (input: Record<string, unknown>) => Promise<unknown>;
};
type ModelContext = {
  registerTool: (tool: AgentTool) => unknown;
  unregisterTool?: (name: string) => void;
};

declare global {
  interface Window {
    agentTools?: Record<string, AgentTool>;
    __kite?: {
      agentToolCalled?: (tool: string) => void;
      visitor?: () => Record<string, unknown>;
    };
  }
}

// Tells the site's analytics (kite-analytics.js) that an agent is driving the
// page: only agents call these tools.
function withAgentCallNote(tool: AgentTool): AgentTool {
  return {
    ...tool,
    execute: (input) => {
      try {
        window.__kite?.agentToolCalled?.(tool.name);
      } catch {
        // Analytics must never fail a tool call.
      }
      return tool.execute(input);
    },
  };
}

// llms.txt says how to act; llms-full.txt carries what every page says
// sections, so one call answers what an agent is
// usually asked instead of a crawl of every page.
const read = (path: string) =>
  fetch(path)
    .then((response) => (response.ok ? response.text() : undefined))
    .catch(() => undefined);

// The site's actions as tools an agent calls instead of driving the page.
// Registered with WebMCP where the browser has it, and always on
// `window.agentTools`, which llms.txt points agents to, so an agent that can
// run script on the page reaches the same tools without WebMCP.
export function buildAgentTools(site: AgentSiteInfo): AgentTool[] {
  return [
    {
      name: 'get_site_info',
      description: `What ${site.brandName} is and offers, how to reach them, the text of its pages (on a large site, its main pages and a link to each section's text), and the actions an agent can take here.`,
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: async () => {
        return {
          name: site.brandName,
          actions: {
            send_message: `Sends ${site.brandName} a message by email straight away and returns once it is sent. Send each request once.`,
            endpoint: `The same send as send_message, for clients without a browser: POST ${new URL(SEND_MESSAGE_ENDPOINT, window.location.origin).href} with the send_message input as JSON`,
          },
          // Summary, contact details and the page index.
          guide: await read('/llms.txt'),
          page_text: await read(LLMS_FULL_PATH),
        };
      },
    },
    {
      name: 'send_message',
      description: `Email ${site.brandName} a question, or a quote, appointment or reservation request they confirm by reply. It books nothing. It reaches them by email and they reply to the email address given. Put dates, times, party size or quantities in "details". It sends at once, with no confirmation step.`,
      annotations: { readOnlyHint: false, consequentialHint: true },
      inputSchema: {
        type: 'object',
        required: ['email', 'message'],
        properties: {
          email: {
            type: 'string',
            format: 'email',
            description: 'Email address the business replies to',
          },
          message: { type: 'string', description: 'The message itself' },
          name: { type: 'string', description: "The sender's name" },
          phone: {
            type: 'string',
            description: 'Phone number for a call back',
          },
          subject: { type: 'string', description: 'Short subject line' },
          details: {
            type: 'object',
            description:
              'Structured specifics as text values, e.g. {"date": "2026-12-04", "time": "19:30", "party_size": "4"}',
            additionalProperties: { type: 'string' },
          },
        },
      },
      execute: async (input) => {
        const message = contactMessageFrom(input);
        const invalid = contactError(message);
        if (invalid) return { ok: false, error: invalid };
        const sent = await sendContactMessage(
          message,
          'agent',
          '',
          window.__kite?.visitor?.(),
        ).catch((error: unknown) => ({
          ok: false as const,
          status: 0,
          error: String(error),
        }));
        return sent.ok
          ? {
              ok: true,
              sent_to: site.brandName,
              reply_by: 'email',
              reply_to: message.email,
            }
          : sent;
      },
    },
  ];
}

export function AgentTools({ site }: { site: AgentSiteInfo }) {
  useEffect(() => {
    const tools = buildAgentTools(site).map(withAgentCallNote);
    window.agentTools = Object.fromEntries(
      tools.map((tool) => [tool.name, tool]),
    );
    // Chrome moved the API from navigator to document; take either.
    const context = ((document as unknown as { modelContext?: ModelContext })
      .modelContext ??
      (navigator as unknown as { modelContext?: ModelContext })
        .modelContext) as ModelContext | undefined;
    const registered: string[] = [];
    for (const tool of tools) {
      try {
        context?.registerTool(tool);
        if (context) registered.push(tool.name);
      } catch (error) {
        console.warn('[webmcp] could not register', tool.name, error);
      }
    }
    return () => {
      for (const name of registered) {
        try {
          context?.unregisterTool?.(name);
        } catch {
          // Already gone with the page.
        }
      }
    };
  }, [site]);
  return null;
}
