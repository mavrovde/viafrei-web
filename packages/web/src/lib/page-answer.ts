/**
 * The one place that decides the response code of an object's page (viafrei-web#358): a station, a place, a stop, a
 * charging site, a filling station, a road, a motorway, an exit, a Land. Every dynamic route under `pages/[lang]` hands
 * its resolver to `objectPage`; no route and no resolver names a code (`test/page-answer-routes.test.ts`).
 *
 *   current  200  the page at its one address
 *   moved    301  another address holds it now (a renamed site, another spelling, a slash at the end): one step, kept for a time only
 *   ended    410  the API says it is closed for good
 *   unknown  404  the API says there is none, or the address can be none
 *   untold   503  nobody can say now: ask again
 *
 * `ended` and `unknown` are claims about the address, so of an answer they are read from the API's OWN problem alone
 * (`toldBy`): a timeout, an old copy, an error page in between, an operation switched off and an unreadable body are
 * `untold`, never a page a search engine drops.
 */
import type { CachedAnswer } from "../api/cache.js";
import { stationStopPath, STOP_KEY } from "../features/station/stops.js";
import { isLang, t } from "../i18n/index.js";
import type { MessageKey } from "../i18n/index.js";
import { isObj } from "../shared/json.js";
import { energyPath, isEnergySlug, townEnergyPath } from "../site/energy.js";
import { canonicalMotorway, motorwayExitPath, motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { isPlaceSlug, placePath } from "../site/places.js";
import { roadAddress, roadPath } from "../site/roads.js";
import { stateAddress, statePath } from "../site/states.js";
import { isStationSlug, stationPath } from "../site/stations.js";
import { DEGRADED_HEADER, degradedPage, notAPerson } from "./degraded.js";
import { logLine } from "./log.js";
import { forgetGone } from "./page-held.js";
import { SETTINGS } from "./settings.js";

type Path = `/${string}`;
/** A link the 404 page offers: a place of the name asked for, the road of an exit, the list of the motorways. */
type NearLink = { readonly name: string; readonly path: Path };

export type NoPage =
  | { readonly state: "moved"; readonly to: Path }
  | { readonly state: "ended" }
  | { readonly state: "unknown"; readonly near?: readonly NearLink[] }
  | Untold;
/** `retryAfterS`: when to ask again, when it is known (a busy server's measured time). */
type Untold = { readonly state: "untold"; readonly retryAfterS?: number | undefined };
type PageState = { readonly state: "current" } | NoPage;
/**
 * The page's one address, and since when its source no longer lists its object: for the time viafrei-api waits before it
 * calls it closed, the page stands with the last facts known and says so (owner 2026-12-28).
 */
type Current = {
  readonly state: "current";
  readonly path: Path;
  readonly lastReportedAt?: string;
  /** The parts the page's body still waits for when its head can leave; none for a page resolved whole. */
  readonly whole?: Promise<unknown>;
};
/** What a resolver answers: the page (`P`), or why there is none at the address asked for. `chosen`: a filter form's fields, answered at the address of the choice (303). */
export type PageAnswer<P> = (Current & P) | NoPage | { readonly state: "chosen"; readonly to: Path };

/** The code of a state and the headers that belong to it. A 301 without an end is kept by a browser for good, and an address that changes its direction later would send it in a circle. */
export function codeOf(s: PageState | { readonly state: "chosen"; readonly to: Path }): { readonly status: 200 | 301 | 303 | 404 | 410 | 503; readonly headers: Record<string, string> } {
  switch (s.state) {
    case "current":
      return { status: 200, headers: {} };
    case "moved":
      return { status: 301, headers: { location: s.to, "cache-control": `public, max-age=${String(SETTINGS.legacyRedirectMaxAgeS)}` } };
    case "chosen":
      return { status: 303, headers: { location: s.to } };
    // kept by nobody: an object back again is a page at the next ask
    case "ended":
      return { status: 410, headers: { "cache-control": "no-store" } };
    case "unknown":
      return { status: 404, headers: { "cache-control": "no-store" } };
    case "untold":
      return { status: 503, headers: { "retry-after": String(s.retryAfterS ?? SETTINGS.unavailableRetryAfterS), "cache-control": "no-store", [DEGRADED_HEADER]: "1" } };
  }
}

/**
 * Puts a code on a page that is rendered all the same: the search's when nothing of it can be told now. Without the
 * degraded mark, which is the mark of the page that asks for itself again.
 */
export function answerWith(response: { status?: number; readonly headers: Headers }, code: ReturnType<typeof codeOf>): void {
  response.status = code.status;
  for (const [k, v] of Object.entries(code.headers)) if (k !== DEGRADED_HEADER) response.headers.set(k, v);
}

/** What an answer without data says of the address. */
export function toldBy(a: Exclude<CachedAnswer<unknown>, { state: "fresh" | "stale" }>): { readonly state: "ended" | "unknown" | "untold" } {
  if (a.state !== "not-found" || a.said !== true) return { state: "untold" };
  return { state: a.gone === true ? "ended" : "unknown" };
}

type Told = Extract<CachedAnswer<unknown>, { state: "fresh" | "stale" }>;
const pageMeta = (a: Told): Readonly<Record<string, unknown>> => {
  const page = a.envelope.meta?.["page"];
  return isObj(page) ? page : {};
};
/** When the source last listed an object it lists no longer (`meta.page.lastReportedAt`), as a part of the page's answer. */
export function lastReportedOf(a: Told): Pick<Current, "lastReportedAt"> {
  const at = pageMeta(a)["lastReportedAt"];
  return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? { lastReportedAt: at } : {};
}

/**
 * A state nobody can tell, as an answer (#1205): a person gets a small page in their language that asks for itself again,
 * everybody else the bare 503; both with `Retry-After`, never kept. `retryAfterS`: a time known to be needed (a busy
 * server's), which the person's page waits too.
 */
export function untoldAnswer(lang: Lang, request: Request, retryAfterS?: number): Response {
  const { status, headers } = codeOf({ state: "untold", retryAfterS });
  if (notAPerson(request.headers)) return new Response(null, { status, headers });
  return new Response(degradedPage(lang, new URL(request.url), retryAfterS), { status, headers: { ...headers, "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
}

type Params = Readonly<Record<string, string | undefined>>;
type Kind = {
  /** The route file under `pages/[lang]`. */
  readonly route: string;
  /** The address its page would stand at, for parameters that can name one; null for any other. */
  readonly path: (lang: Lang, p: Params) => Path | null;
  /** The 404 page's own words, where the kind has them. */
  readonly words?: { readonly title: MessageKey; readonly text: MessageKey };
};
const slugAt = (route: string, isSlug: (s: string) => boolean, path: (lang: Lang, slug: string) => Path): Kind => ({ route, path: (lang, { slug = "" }) => (isSlug(slug) ? path(lang, slug) : null) });
const roadAt = (lang: Lang, p: Params): Path | null => {
  const road = canonicalMotorway(p["road"] ?? "");
  if (road === null) return null;
  const rest = p["rest"] ?? "";
  return rest === "" ? motorwayPath(lang, road) : motorwayExitPath(lang, road, rest);
};

/** The kinds of object that have a page. A dynamic route under `pages/[lang]` that is not here fails the build's test. */
export const OBJECT_KINDS = {
  station: slugAt("station/[slug].astro", isStationSlug, stationPath),
  stop: { route: "station/[slug]/stop/[stop].astro", path: (lang, { slug = "", stop = "" }) => (isStationSlug(slug) && STOP_KEY.test(stop) ? stationStopPath(lang, slug, stop) : null) },
  place: slugAt("place/[slug].astro", isPlaceSlug, placePath),
  townFuel: slugAt("place/[slug]/fuel.astro", isPlaceSlug, (lang, slug) => townEnergyPath("fuel", lang, slug)),
  townCharging: slugAt("place/[slug]/charging.astro", isPlaceSlug, (lang, slug) => townEnergyPath("charging", lang, slug)),
  charging: slugAt("charging/[slug].astro", isEnergySlug, (lang, slug) => energyPath("charging", lang, slug)),
  fuel: slugAt("fuel/[slug].astro", isEnergySlug, (lang, slug) => energyPath("fuel", lang, slug)),
  road: { route: "road/[...rest].astro", path: (lang, { rest = "" }) => (roadAddress(rest).kind === "id" ? roadPath(lang, rest) : null) },
  motorway: { route: "autobahn/[road]/[...rest].astro", path: roadAt, words: { title: "notFound.motorwayTitle", text: "notFound.motorwayText" } },
  exit: { route: "autobahn/[road]/[...rest].astro", path: roadAt, words: { title: "notFound.exitTitle", text: "notFound.exitText" } },
  state: slugAt("state/[slug].astro", (s) => stateAddress(s).kind === "slug", statePath),
} as const satisfies Readonly<Record<string, Kind>>;
export type ObjectKind = keyof typeof OBJECT_KINDS;

/**
 * Where the page asked for at `p` stands now, null when it stands there. Told by the answer's own word on the address
 * (`meta.page.slug`), else by `own`, the slug its data carries (an API without that word). Asked BEFORE the data is
 * read: a former address may come with none (`data: null`, a filling station's). A slug no page can have is untold.
 */
export function movedOf(a: Told, kind: ObjectKind, lang: Lang, p: Params, own: string | null = null): NoPage | null {
  const name = "rest" in p ? "rest" : "slug";
  const { slug } = pageMeta(a);
  const now = typeof slug === "string" ? slug : own;
  if (now === null || now === p[name]) return null;
  const to = OBJECT_KINDS[kind].path(lang, { ...p, [name]: now });
  return to === null ? { state: "untold" } : { state: "moved", to };
}

/** What the 404 page says for an address without a page (`locals.noPage`, `layouts/NotFound.astro`): the address's language, its code, its words and links. */
export type NoPageWords = { readonly lang: Lang; readonly code: ReturnType<typeof codeOf>; readonly title: string; readonly text: string; readonly near: readonly NearLink[] };

function noPageWords(lang: Lang, kind: Kind, s: { readonly state: "ended" | "unknown"; readonly near?: readonly NearLink[] }): NoPageWords {
  const near = s.near ?? [];
  const several = { title: "notFound.choiceTitle", text: "notFound.choiceText" } as const;
  const none = { title: "notFound.title", text: near.length === 1 ? "notFound.near" : "notFound.text" } as const;
  const words = (s.state === "unknown" ? kind.words : undefined) ?? (near.length > 1 ? several : none);
  return { lang, code: codeOf(s), title: t(lang, words.title), text: t(lang, words.text), near };
}

/** Whether a page's body came; why not is logged. */
async function cameWhole(kind: ObjectKind, whole: Promise<unknown> | undefined): Promise<boolean> {
  try {
    await whole;
    return true;
  } catch (err) {
    logLine(40, { kind: "page_not_whole", key: kind, err }, "a page's body did not come: no page without it for a client that is no person");
    return false;
  }
}

/** What `objectPage` reads of Astro's global in a route. */
type Route = { readonly params: Params; readonly url: URL; readonly request: Request; readonly locals: Pick<App.Locals, "noPage" | "lastReportedAt">; readonly rewrite: (to: string) => Promise<Response> };

const pathOf = (to: string): string => to.split(/[?#]/u, 1)[0]!;

/** The whole answer where an address has no page: the 301, the 503, or the 404 page with its words (also the middleware's, for an old address). */
export function noPageAnswer(astro: Pick<Route, "request" | "locals" | "rewrite">, kind: ObjectKind, lang: Lang, a: Exclude<PageAnswer<unknown>, { state: "current" }>): Response | Promise<Response> {
  if (a.state === "untold") return untoldAnswer(lang, astro.request);
  if ("to" in a) return new Response(null, codeOf(a));
  astro.locals.noPage = noPageWords(lang, OBJECT_KINDS[kind], a);
  // not to "/404": Astro gives that one route the code 404 whatever its page says
  return astro.rewrite(`/${lang}/404`);
}

/**
 * An object's page or the whole answer in its place: the route returns a `Response` as it is and renders anything else.
 * A page stands at one address: asked for under any other form of it (a slash at the end, an encoded letter) it is the
 * 301 there, the query kept. A copy held of an address that no longer holds its page is dropped (`lib/page-held.ts`).
 * A person's page leaves with its head and fills in the same answer. Whoever keeps or judges an answer (a crawler, a
 * script) gets the whole page or none: a page whose body did not come is untold, never a 200 with what stands in its place.
 */
export async function objectPage<P>(astro: Route, kind: ObjectKind, resolve: (lang: Lang) => Promise<PageAnswer<P>>): Promise<Response | Extract<PageAnswer<P>, { state: "current" }> & { readonly lang: Lang }> {
  const lang = astro.params["lang"] ?? "";
  if (!isLang(lang)) return astro.rewrite("/404");
  const a = await resolve(lang);
  if (a.state === "current") {
    if (a.path === astro.url.pathname) {
      if (notAPerson(astro.request.headers) && !(await cameWhole(kind, a.whole))) return untoldAnswer(lang, astro.request);
      astro.locals.lastReportedAt = a.lastReportedAt;
      return { ...a, lang };
    }
    return new Response(null, codeOf({ state: "moved", to: `${a.path}${astro.url.search}` as Path }));
  }
  // the address itself holds nothing any more. A form's choice says nothing of the address it was sent from (anybody can
  // send one), nor does a 301 to the same path (a query left out)
  const own = OBJECT_KINDS[kind].path(lang, astro.params);
  if (own !== null && a.state !== "untold" && a.state !== "chosen" && !(a.state === "moved" && pathOf(a.to) === own)) forgetGone(own);
  return noPageAnswer(astro, kind, lang, a);
}
