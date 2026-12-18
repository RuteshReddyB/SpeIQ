// The response every llms.txt route gives: the file as plain text, 404 when
// the site has no such file, and 503 when the CMS cannot be read.
export async function llmsResponse(
  name: string,
  read: () => Promise<string | null>,
): Promise<Response> {
  const headers = {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  try {
    const text = await read();
    if (text === null)
      return new Response('Not found.\n', { status: 404, headers });
    return new Response(text, { headers });
  } catch (error) {
    console.error(`[${name}] CMS read failed`, error);
    return new Response('Site information is temporarily unavailable.\n', {
      status: 503,
      headers: { ...headers, 'Retry-After': '30' },
    });
  }
}

// `?part=N` of a split file; 1 when absent, NaN unless written as the links
// write it, so one file has one address.
export function requestedPart(request: Request): number {
  const value = new URL(request.url).searchParams.get('part');
  return value === null
    ? 1
    : /^[2-9]$|^[1-9]\d{1,3}$/.test(value)
      ? Number(value)
      : NaN;
}
