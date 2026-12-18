'use client';

// An inline <script> for the layout head that runs from the server HTML at
// parse time. React never runs a <script> it creates on the client, and its dev
// build reports one as a console error ("Encountered a script tag..."), which
// the preview shows. So the tag renders only on the server and in the
// hydration that adopts it; a layout rendered on the client from scratch (the
// bare `__next_error__` shell Next serves for a 404 in dev) gets no tag, which
// is what it ran before. After hydration React drops the spent tag from <head>.
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

export default function InlineScript({
  id,
  code,
}: {
  id: string;
  code: string;
}) {
  const inServerHtml = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  return inServerHtml ? (
    <script id={id} dangerouslySetInnerHTML={{ __html: code }} />
  ) : null;
}
