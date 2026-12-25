/** The answers without a body that a route gives. */
type Named = Readonly<Record<string, string>>;

/** An answer without a body, kept by nobody unless `headers` say otherwise. */
export function emptyAnswer(status: number, headers: Named = {}): Response {
  // by `Headers`, for which a name is the same in any case: two spellings in one object would be sent as two values
  const own = new Headers(headers);
  if (!own.has("cache-control")) own.set("cache-control", "no-store");
  return new Response(null, { status, headers: own });
}

/** What a route answers to every method but `allow`: 405, with the headers of its other answers. */
export const onlyMethod =
  (allow: "GET" | "POST", headers: Named = {}) =>
  (): Response =>
    emptyAnswer(405, { ...headers, allow });
