/**
 * The signature a page puts on a fragment's query, and the fragment's check of it (viafrei-web#287): a fragment whose
 * query names what is read (a point, a label) answers only for a query a page of this site issued. The page signs the
 * query's values and an expiry with a key only the server holds; the fragment recomputes the signature and refuses
 * anything else before it reads. A signature says nothing about the visitor: no address, no agent, no cookie.
 *
 *  - The signature: HMAC-SHA-256 (base64url, 43 characters) over `JSON.stringify(["v1", scope, expires, ...values])`.
 *    `scope` names the fragment, so one fragment's signature is none of another's; the values are signed as text in a
 *    fixed order, so no value can be moved into its neighbour.
 *  - The expiry: Unix seconds, `FRAGMENT_TOKEN_LIFETIME_S` after the page was rendered. Accepted until
 *    `FRAGMENT_TOKEN_SKEW_S` past it (two replicas' clocks), and never when it lies further ahead than a lifetime and
 *    the skew (a signature made under a longer lifetime, since shortened).
 *  - The keys: `WEB_FRAGMENT_KEY`, 64 hex characters (32 bytes), the same in every replica (a page one replica signed
 *    is checked by another), and `WEB_FRAGMENT_PREVIOUS_KEY`, the key before a rotation: pages sign with the current
 *    key only, the fragment accepts both, so the pages rendered before the rotation keep working for their lifetime.
 *    A set value of another shape is refused (thrown, naming the variable, never its value). No key: nothing is
 *    signed and every check fails (`no_key`); there is no per-process or built-in key.
 *
 * Compared in constant time (`timingSafeEqual`). Neither a key nor a signature is ever logged.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { readSetting, SETTINGS } from "./settings.js";

/** How long after a page's render its fragment signatures are accepted, seconds. */
export const FRAGMENT_TOKEN_LIFETIME_S = SETTINGS.fragmentTokenLifetimeS;
/** How far past its expiry (and past a lifetime ahead) a signature is still accepted, seconds: the replicas' clocks. */
export const FRAGMENT_TOKEN_SKEW_S = SETTINGS.fragmentTokenSkewS;

export const FRAGMENT_KEY_ENV = "WEB_FRAGMENT_KEY";
export const FRAGMENT_PREVIOUS_KEY_ENV = "WEB_FRAGMENT_PREVIOUS_KEY";
/** A key's one shape, the overload pass key's (`overload/pass.ts`): 32 bytes as hex. */
export const FRAGMENT_KEY_HEX = /^[0-9a-fA-F]{64}$/;
/** The query parameters a signed fragment query carries beside its own: the expiry and the signature. */
export const FRAGMENT_EXPIRES_PARAM = "x";
export const FRAGMENT_SIGNATURE_PARAM = "s";

export type FragmentKeys = { readonly current: Buffer; readonly previous?: Buffer };
type Env = Readonly<Record<string, string | undefined>>;

const keyOf = (env: Env, name: string): Buffer | undefined => {
  const raw = (env[name] ?? "").trim();
  if (raw === "") return undefined;
  if (!FRAGMENT_KEY_HEX.test(raw)) throw new Error(`${name} must be exactly 64 hex characters`);
  return Buffer.from(raw, "hex");
};

/**
 * The signing keys from the environment; undefined when `WEB_FRAGMENT_KEY` is unset. Throws, naming the variable and
 * never its value, for a key of another shape and for a previous key without a current one.
 */
export function fragmentKeysFrom(env: Env): FragmentKeys | undefined {
  const current = keyOf(env, FRAGMENT_KEY_ENV);
  const previous = keyOf(env, FRAGMENT_PREVIOUS_KEY_ENV);
  if (current === undefined) {
    if (previous !== undefined) throw new Error(`${FRAGMENT_PREVIOUS_KEY_ENV} is set without ${FRAGMENT_KEY_ENV}: pages sign with the current key`);
    return undefined;
  }
  return previous === undefined ? { current } : { current, previous };
}

/**
 * The start's rule (`server/entry.ts` `bootChecked`): while the pages leave their cards to the browser
 * (`WEB_PLACE_CARDS_LATER` 1, the default), the key that signs their queries must be set. A server without it would
 * render frames no fragment answers, so it does not start; with the switch at 0 it starts, and the fragment refuses
 * every query.
 */
export function requireFragmentKeys(env: Env): void {
  if (fragmentKeysFrom(env) === undefined && readSetting("placeCardsLater", env) === 1) throw new Error(`${FRAGMENT_KEY_ENV} must be set (64 hex characters, the same in every replica) while WEB_PLACE_CARDS_LATER is 1: the pages sign their card queries with it`);
}

let held: { readonly current: string; readonly previous: string; readonly keys: FragmentKeys | undefined } | null = null;

/** This process's keys, read from its environment at each call (parsed again only when a value changed). */
export function fragmentKeys(env: Env = process.env): FragmentKeys | undefined {
  const current = env[FRAGMENT_KEY_ENV] ?? "";
  const previous = env[FRAGMENT_PREVIOUS_KEY_ENV] ?? "";
  if (held?.current !== current || held.previous !== previous) held = { current, previous, keys: fragmentKeysFrom(env) };
  return held.keys;
}

const macOf = (key: Buffer, scope: string, values: readonly string[], expiresS: number): Buffer => createHmac("sha256", key).update(JSON.stringify(["v1", scope, expiresS, ...values])).digest();

/** The signature of `values` under `scope`, expiring at `expiresS` (Unix seconds). */
export function signFragment(key: Buffer, scope: string, values: readonly string[], expiresS: number): string {
  return macOf(key, scope, values, expiresS).toString("base64url");
}

/** The expiry of a signature made now. */
export function fragmentExpiry(nowMs: number, lifetimeS: number = FRAGMENT_TOKEN_LIFETIME_S): number {
  return Math.floor(nowMs / 1000) + lifetimeS;
}

/** Why a signed query is refused: closed words, the log line's. */
export const FRAGMENT_REFUSALS = ["no_key", "unsigned", "malformed", "expired", "signature"] as const;
export type FragmentVerdict = "ok" | (typeof FRAGMENT_REFUSALS)[number];

export type FragmentCheck = {
  readonly keys: FragmentKeys | undefined;
  readonly scope: string;
  readonly values: readonly string[];
  /** The query's expiry and signature as they arrived; null for a parameter the query does not carry. */
  readonly expires: string | null;
  readonly signature: string | null;
  readonly nowMs: number;
  readonly lifetimeS?: number;
  readonly skewS?: number;
};

/** Whether the signature is the one a page made for these values: under the current or the previous key, unexpired. */
export function verifyFragment(c: FragmentCheck): FragmentVerdict {
  if (c.keys === undefined) return "no_key";
  if (c.expires === null && c.signature === null) return "unsigned";
  if (c.expires === null || c.signature === null || !/^\d{1,12}$/u.test(c.expires) || !/^[A-Za-z0-9_-]{43}$/u.test(c.signature)) return "malformed";
  const expiresS = Number(c.expires);
  const given = Buffer.from(c.signature, "base64url");
  // both keys are always tried, so the time taken does not say which one signed
  const byCurrent = timingSafeEqual(given, macOf(c.keys.current, c.scope, c.values, expiresS));
  const byPrevious = c.keys.previous !== undefined && timingSafeEqual(given, macOf(c.keys.previous, c.scope, c.values, expiresS));
  if (!byCurrent && !byPrevious) return "signature";
  const nowS = c.nowMs / 1000;
  const skewS = c.skewS ?? FRAGMENT_TOKEN_SKEW_S;
  if (nowS > expiresS + skewS || expiresS > nowS + (c.lifetimeS ?? FRAGMENT_TOKEN_LIFETIME_S) + skewS) return "expired";
  return "ok";
}
