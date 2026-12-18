import { fontStylesheetResponse } from '../../../lib/font-stylesheet';

export const runtime = 'nodejs';

export function GET(request: Request): Promise<Response> {
  return fontStylesheetResponse(new URL(request.url).search);
}
