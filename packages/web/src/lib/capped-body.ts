/**
 * A request's body read up to a cap of BYTES and no further (review N3 of the location island; the security review of
 * 0.12.15 for `/_vf/pass` and `/fragment/sid`): `req.text()` buffers the whole upload before any check, so an
 * unauthenticated client could make the process hold any size it sends. A declared `content-length` above the cap is
 * refused before any read; otherwise the stream is read, its bytes counted, and cancelled at the first byte past the
 * cap, whatever the header claimed. Only a body within the cap is decoded, for its caller to parse.
 */

/** What was read: the body's text, a body past the cap (`over`, a 413), or a stream that failed (`failed`, a 400). */
export type CappedBody = { readonly kind: "ok"; readonly text: string } | { readonly kind: "over" } | { readonly kind: "failed" };

export async function cappedBody(req: Request, maxBytes: number): Promise<CappedBody> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) return { kind: "over" };
  if (req.body === null) return { kind: "ok", text: "" };
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.byteLength;
      if (n > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { kind: "over" };
      }
      parts.push(value);
    }
  } catch {
    return { kind: "failed" };
  }
  const all = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.byteLength;
  }
  return { kind: "ok", text: new TextDecoder("utf-8", { fatal: false }).decode(all) };
}
