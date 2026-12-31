/**
 * The exit list the exit sitemap and the exit pages' robots BOTH read (viafrei-web#13 review, #358): the motorway
 * register's junctions (`listMotorways` with every junction), ruled by `features/motorway/exit-register.ts`. The
 * traffic of the moment is no part of it, so a page is not indexable today and `noindex` tomorrow. The API's exit
 * catalogue is not asked: it lists an exit without a parking site only while a closure or roadworks stands there.
 *
 * Kept in the sitemaps' own cache (`sitemapApiCache`), asked at most every `CATALOGUE_RULE.freshMs`.
 */
import { readOrNull } from "./failed-reads.js";
import type { ApiCache } from "../api/cache.js";
import { type ExitAddress, type ExitRegister, exitRegisterOf } from "../features/motorway/exit-register.js";
import { SETTINGS } from "./settings.js";
import { MOTORWAYS_PATH, SITEMAP_API_TIMEOUT_MS, sitemapApiCache } from "./sitemap-api.js";
import { sitemapOutdated } from "./sitemap-held.js";

const REGISTER_PARAMS = { with_exits: true } as const;

/** Each kept answer's register, worked out once: an exit page asks it on every request. */
const registers = new WeakMap<object, ExitRegister | null>();
function registerOf(data: unknown): ExitRegister | null {
  if (typeof data !== "object" || data === null) return null;
  const known = registers.get(data);
  if (known !== undefined) return known;
  const register = exitRegisterOf(data);
  registers.set(data, register);
  return register;
}

/** The last register this process read whole: what the exit file and the pages fall back to. */
let heldExits: ExitRegister | null = null;
/** The API origin whose exit list `warmExitList` has asked. */
let warmed: string | null = null;
/** The warm-up's next try. */
let warmTimer: NodeJS.Timeout | undefined;

/** The exit list, `held` when the register gave none now and this is the last one this process read whole. */
type ExitList = { readonly register: ExitRegister; readonly held: boolean };

/**
 * The register's exit list, else (a failure past the cache's day, a 4xx, a register with no junction in it: an answer
 * gone wrong, which would take every exit page out of an index) the last one this process read, held for the life of
 * the process as the exit file's last body is (`sitemap-held.ts`); null when the process never read one.
 */
export async function readExits(cache: ApiCache, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<ExitList | null> {
  const a = await cache.get<unknown, typeof MOTORWAYS_PATH>(MOTORWAYS_PATH, REGISTER_PARAMS, { apiLang: "de", timeoutMs });
  const register = a.state === "fresh" || a.state === "stale" ? registerOf(a.envelope.data) : null;
  if (register !== null) {
    // the exit file and the pages say one thing: another list is another file
    if (register !== heldExits) sitemapOutdated("sitemap-exits");
    heldExits = register;
    return { register, held: false };
  }
  // a 200 that gave no list is kept for the rule's fresh hours like any answer: dropped, so the next read asks the API
  cache.forget(MOTORWAYS_PATH, REGISTER_PARAMS, { apiLang: "de" });
  return heldExits === null ? null : { register: heldExits, held: true };
}

/**
 * What the exit list says of an exit page: the address it names as its canonical (its own, or the first point's of its
 * interchange), that the register does not hold it, or that nobody can say yet. "unknown" is never "unlisted": a page
 * dropped from an index because this process has not read the list is a page lost for nothing.
 */
export type ExitVerdict = ExitAddress | "unlisted" | "unknown";

/**
 * The verdict on `<road>/<segment>`. "unknown" when no list answers within `timeoutMs` and the process holds none: the
 * exit file is a 503 then, and so is the page for a client that is no person (`exitDecidedFor`).
 */
export async function exitVerdict(cache: ApiCache, road: string, segment: string, timeoutMs: number = SITEMAP_API_TIMEOUT_MS): Promise<ExitVerdict> {
  const list = await readExits(cache, timeoutMs);
  return list === null ? "unknown" : (list.register.canonicalOf(road, segment) ?? "unlisted");
}

/**
 * Whether a motorway whose own read names no junction truly has none (the A320, the A640): the whole register is loaded,
 * for it holds other roads', and has none of this one either. False when that register is empty or was not read now
 * (`held`: a list kept only by this process): nobody can say then.
 */
export async function hasNoExits(cache: ApiCache, road: string, timeoutMs?: number): Promise<boolean> {
  const list = await readExits(cache, timeoutMs);
  return list !== null && !list.held && !list.register.roads.has(road);
}

/** The pause between two tries of the exit list's warm-up, while the process holds none. */
export const EXITS_WARM_PAUSE_MS = SETTINGS.exitsWarmPauseMs;

/**
 * Asks the exit list from the process's first request (the readiness probe's, before any visitor), with the list's own
 * deadline: an exit page reads it under the page's short deadline, which a cold read of the whole register can miss. A
 * read that gives no list is asked again after `EXITS_WARM_PAUSE_MS`, one at a time, until the process holds one (this
 * read's, a page's or the exit file's); then it ends. Idempotent per API origin.
 */
export function warmExitList(apiUrl: string): void {
  if (warmed === apiUrl) return;
  warmed = apiUrl;
  clearTimeout(warmTimer);
  const ask = async (): Promise<void> => {
    if (heldExits === null) await readOrNull(MOTORWAYS_PATH, readExits(sitemapApiCache(apiUrl)));
    if (heldExits !== null || warmed !== apiUrl) return;
    warmTimer = setTimeout(() => void ask(), EXITS_WARM_PAUSE_MS);
    warmTimer.unref();
  };
  void ask();
}

/** Forget the held exit list and the warm-up (tests: each starts from an empty process). */
export function clearHeldExits(): void {
  heldExits = null;
  warmed = null;
  clearTimeout(warmTimer);
}
