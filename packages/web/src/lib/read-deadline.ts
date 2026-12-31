/**
 * viafrei-web#116: a read's deadline, cleared once the read is done. The platform's timeout signal (`AbortSignal`'s
 * `timeout`) keeps its timer, and with it the signal, alive until the deadline passes even after the answer came, so a
 * busy process held every recent read's signal (about 20 MiB in the place load test); this timer goes the moment the
 * caller calls `clear`. Every read with a deadline uses it (`test/heap-budget-116.test.ts` refuses the platform's
 * timeout signal anywhere in src).
 */
export function readDeadline(timeoutMs: number): { readonly signal: AbortSignal; readonly clear: () => void } {
  const c = new AbortController();
  const t = setTimeout(() => { c.abort(new DOMException("the read missed its deadline", "TimeoutError")); }, timeoutMs);
  return { signal: c.signal, clear: () => { clearTimeout(t); } };
}

/** Resolve with `p`, or with `fallback` once `ms` passed — whichever is first. Never rejects if `p` does not. */
export async function withDeadline<T, F>(p: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([p, new Promise<F>((r) => { timer = setTimeout(() => r(fallback), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}
