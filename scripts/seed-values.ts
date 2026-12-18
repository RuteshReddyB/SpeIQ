import type { Field } from 'payload';

type FieldShape = {
  type?: string;
  name?: string;
  fields?: Field[];
  tabs?: { name?: string; fields?: Field[] }[];
  blocks?: { slug: string; fields?: Field[] }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Every data field of a group set to null, as `clearNulls` then shapes it.
function clearedGroup(fields: Field[] | undefined): Record<string, unknown> {
  const cleared: Record<string, unknown> = {};
  const collect = (list: Field[] | undefined) => {
    for (const f of (list ?? []) as FieldShape[]) {
      if (f.type === 'ui') continue;
      if (f.type === 'tabs') {
        for (const tab of f.tabs ?? []) {
          if (tab.name) cleared[tab.name] = null;
          else collect(tab.fields);
        }
      } else if (f.name) {
        cleared[f.name] = null;
      } else {
        collect(f.fields);
      }
    }
  };
  collect(fields);
  clearNulls(fields, cleared);
  return cleared;
}

// A manifest's null on a named group or a list means "clear it", but Payload's
// hooks read a group's fields off it and the Postgres adapter looks for `$push`
// in a list, so a null there throws. Rewrite it in place to what clears: the
// group with each of its fields cleared, a list with no rows. A null row inside
// a list is not a row, so it is dropped. Run it on the merged write, the data
// Payload receives: a null group left out of that write keeps its stored value.
export function clearNulls(fields: Field[] | undefined, data: unknown): void {
  if (!fields || !isRecord(data)) return;
  for (const f of fields as FieldShape[]) {
    if (f.type === 'ui') continue;
    if (f.type === 'tabs') {
      for (const tab of f.tabs ?? []) {
        if (!tab.name) clearNulls(tab.fields, data);
        else if (data[tab.name] === null)
          data[tab.name] = clearedGroup(tab.fields);
        else clearNulls(tab.fields, data[tab.name]);
      }
      continue;
    }
    if (!f.name) {
      // row, collapsible, unnamed group: children share this namespace.
      clearNulls(f.fields, data);
      continue;
    }
    const value = data[f.name];
    if (f.type === 'group') {
      if (value === null) data[f.name] = clearedGroup(f.fields);
      else clearNulls(f.fields, value);
    } else if (f.type === 'array' || f.type === 'blocks') {
      if (value === null) {
        data[f.name] = [];
        continue;
      }
      if (!Array.isArray(value)) continue;
      const rows = value.filter((row) => row !== null);
      data[f.name] = rows;
      for (const row of rows) {
        if (f.type === 'array') {
          clearNulls(f.fields, row);
        } else {
          const slug = isRecord(row) ? row.blockType : undefined;
          clearNulls(f.blocks?.find((b) => b.slug === slug)?.fields, row);
        }
      }
    }
  }
}

export type TimeLimitResult =
  | { outcome: 'done'; ms: number }
  | { outcome: 'failed'; ms: number; error: unknown }
  | { outcome: 'timeout'; ms: number };

/**
 * Wait for `work` at most `limitMs`, and say how it ended.
 *
 * For a seed step that is never fatal. A held database can keep such a step
 * waiting until the compute suspends, and the seed then still ends with
 * success, so the design waits the whole time. A limit turns that into a short
 * wait and a line that says so.
 *
 * The work is not cancelled: the seed exits soon after, and the exit closes
 * its connections. A late rejection is caught here, so it cannot end the
 * process as an unhandled rejection after the limit.
 */
export async function withinTimeLimit(
  work: Promise<unknown>,
  limitMs: number,
): Promise<TimeLimitResult> {
  const started = Date.now();
  const settled = work.then(
    (): TimeLimitResult => ({ outcome: 'done', ms: Date.now() - started }),
    (error: unknown): TimeLimitResult => ({
      outcome: 'failed',
      ms: Date.now() - started,
      error,
    }),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<TimeLimitResult>((resolve) => {
    timer = setTimeout(
      () => resolve({ outcome: 'timeout', ms: Date.now() - started }),
      limitMs,
    );
  });
  try {
    return await Promise.race([settled, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
