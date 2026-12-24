/**
 * An invented source for the pages' tests: every answer of the API stand-in with one source family renamed to an id nobody
 * has heard of, everything the answer states of it unchanged. A page that knows no source by name renders the same.
 */
import type { ApiFetch } from "../src/api/client.js";
import { SITE_CACHE_RULES, createApiCache, type ApiCache } from "../src/api/cache.js";

export const INVENTED = "zz_invented_source";
/** SYNTHETIC licence note of the invented source. */
export const INVENTED_NOTE = "Testbedingung der erfundenen Quelle: nur mit diesem Satz.";

type Json = unknown;
const isObj = (v: Json): v is Record<string, Json> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The families an answer credits or names on a row. */
export function familiesIn(v: Json, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) familiesIn(x, out);
  else if (isObj(v))
    for (const [k, x] of Object.entries(v)) {
      if ((k === "family" || k === "sourceFamily") && typeof x === "string" && x !== "") out.add(x);
      familiesIn(x, out);
    }
  return out;
}

/** `v` with the family `from` called `to` wherever a value or a key is that id. */
export function renamed(v: Json, from: string, to: string): Json {
  if (v === from) return to;
  if (Array.isArray(v)) return v.map((x) => renamed(x, from, to));
  if (!isObj(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k === from ? to : k, renamed(x, from, to)]));
}

/** `v` with a licence note of `family` in every meta that credits it. */
export function noted(v: Json, family: string, note: string): Json {
  if (Array.isArray(v)) return v.map((x) => noted(x, family, note));
  if (!isObj(v)) return v;
  const out = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, noted(x, family, note)]));
  if (Array.isArray(out["attribution"]) && isObj(out["notes"]) && out["attribution"].some((a) => isObj(a) && a["family"] === family)) {
    const n = out["notes"];
    const by = isObj(out["notesByFamily"]) ? out["notesByFamily"] : {};
    out["notes"] = { purpose: [], ...n, condition: [...(Array.isArray(n["condition"]) ? n["condition"] : []), note] };
    out["notesByFamily"] = { ...by, [family]: { condition: [note], purpose: [] } };
  }
  return out;
}

export type Render = (cache: ApiCache) => Promise<string>;

/** The page rendered from the answers at `base`, each passed through `change`; and the families those answers named. */
export async function renderWith(base: string, render: Render, change: (body: Json) => Json = (b) => b): Promise<{ readonly html: string; readonly families: ReadonlySet<string> }> {
  const families = new Set<string>();
  const fetchImpl: ApiFetch = async (u, init) => {
    const r = await fetch(u, init);
    const text = await r.text();
    const body = (text === "" ? null : JSON.parse(text)) as Json;
    familiesIn(body, families);
    return { status: r.status, headers: r.headers, json: () => Promise.resolve(change(body)) };
  };
  return { html: await render(createApiCache({ baseUrl: base, fetchImpl, env: {}, rules: SITE_CACHE_RULES })), families };
}
