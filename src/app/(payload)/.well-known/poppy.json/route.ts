import {
  brandFor,
  discoveryResponse,
} from '../../../../lib/kite-agent/agent-discovery-route';
import { agentActions } from '../../../../payload/agent-actions';
import { poppyDocument } from '../../../../lib/kite-agent/agent-discovery';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return discoveryResponse(request, async (origin) =>
    poppyDocument(await brandFor(origin), origin, agentActions),
  );
}
