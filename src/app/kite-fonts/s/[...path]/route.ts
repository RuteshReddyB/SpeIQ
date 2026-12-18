import { fontFileResponse } from '../../../../lib/font-stylesheet';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  return fontFileResponse((await params).path.join('/'));
}
