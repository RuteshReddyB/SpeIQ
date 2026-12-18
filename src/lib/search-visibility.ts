// The Kite publish sets this on a review copy of a site its owner already has,
// until they publish it to their own domain or ask for it public. NEXT_PUBLIC_
// so the build inlines it: a per-request route has no build-only env at runtime.
export function hiddenFromSearch(): boolean {
  return process.env.NEXT_PUBLIC_KITE_HIDDEN_FROM_SEARCH === '1';
}
