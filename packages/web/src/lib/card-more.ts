/**
 * #938 E1 on viafrei-api (row #14 of the move off the digest): a stop's next departures, behind the "Weitere
 * Abfahrten" fold under its board on a place's stations card (`departuresFold`). Opening the fold asks `/fragment/more`
 * for the next step: `/v1/stop-boards` read at the stop's point from the last departure shown, that stop's departures
 * after it, then the next fold, or the end of the timetable's window, or, after `DEPARTURES_STEPS_MAX` steps, the
 * line naming the time the list was shown up to (2026-12-15: no pointer to an assistant). A step is live and one person's: never kept (no-store), never indexed.
 *
 * Row #21, a motorway card's pages (#1061, as prod 0.11.7 paged them): a card on the road page or an exit page shows its
 * first rows and the pager's fold (`blocks/motorway-card-pager.ts`); opening it asks `/fragment/more?card=<kind>` with
 * the road, the exit, the list's length and the first row wanted. The route writes the page's cards from the same API
 * answers the page is written from (`fetchMotorwayPageFromApi`, the site's API cache) and answers that card's next rows
 * and the next fold, or the end line; 409 when the list's length changed since the page was written (the script reloads
 * the page). Row #14, a place card's pages: the API-rendered place cards carry the main app's first rows and no fold.
 * 2026-12-15, a station board's window past its read: `?card=board` (`features/station/board-more.ts`), one read per open.
 * The parking card's next rows are `?card=parking` (`features/place/parking-next.ts`), one read per open.
 * Any other card is no request (400).
 */
import { esc } from "@viafrei/design";
import { isLang } from "../i18n/index.js";
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import type { ApiCache } from "../api/cache.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, readBlock } from "../blocks/common.js";
import { BLOCKS_COPY, fill } from "../blocks/copy.js";
import { departuresOf } from "../features/station/departures.js";
import { departuresTable } from "../features/station/departures-table.js";
import { fetchMotorwayPageFromApi } from "../features/motorway/read.js";
import { MOTORWAY_PAGER_PAGES_MAX } from "../blocks/motorway-pager.js";
import { boardStep } from "../features/station/board-step.js";
import { parkingStep } from "../features/place/parking-more.js";
import { parkingAskOf } from "../features/place/parking-next.js";
import { townSpeedStep } from "../features/place/speed.js";
import { townMoreAskOf } from "../blocks/speed-town.js";
import { boardMoreAskOf } from "../features/station/board-more.js";
import { cardRowsOf, cardStepHtml, MOTORWAY_CARD_PAGE_SIZE } from "../blocks/motorway-card-pager.js";
import { MOTORWAY_FILTER_KINDS, type MotorwayFilterKind } from "./motorway-filter.js";
import { EXIT_SEGMENT } from "./motorway.js";
import { codeUnitOrder } from "./text-scan.js";
import { SETTINGS } from "./settings.js";
import { PLACE_CARD_NAMES } from "../features/place/names.js";
import { placeCards } from "../features/place/register.js";
import { budgetLeft } from "./page-budget.js";
import { isObj } from "../shared/json.js";
import { unescapeAttr } from "../shared/attributes.js";
import { stepFold } from "../shared/folds.js";

/** The public route. */
const CARD_MORE_ROUTE = "/fragment/more";

/** Headers of every answer: a live list after a person's cursor, kept by nobody (not the browser, not the edge), never indexed. */
export const CARD_MORE_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * The cards the no-script `?<card>=N` of a place page opens, one of them a request, and nothing else on that page is read
 * as a pager parameter: every card but those that say they have no pages. The lifts' name is still read on old addresses.
 */
export const placePagerCards = (): readonly string[] => {
  const unpaged = new Set(placeCards().flatMap((card) => (card.unpaged === true ? [card.id] : [])));
  return PLACE_CARD_NAMES.filter((name) => !unpaged.has(name));
};

/** #938 E1: the `card` word of a stop's departures step on `/fragment/more`. */
const DEPARTURES_CARD = "departures";
/** A stop id as the API writes it (`stopId`). */
const STOP_ID = /^[A-Za-z0-9:_.-]{1,64}$/;
/** A point as the fold writes it: `lat,lon`, at most six decimals. */
const AT = /^-?\d{1,2}(?:\.\d{1,6})?,-?\d{1,3}(?:\.\d{1,6})?$/u;
/** The last departure shown: its planned instant, as the API writes it (UTC). */
const AFTER = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;
/** At most this many steps under one stop (`WEB_DEPARTURES_STEPS_MAX`; the digest's 6). */
export const DEPARTURES_STEPS_MAX = SETTINGS.departuresStepsMax;
/** At most this many steps one no-script request opens server-side (`WEB_DEPARTURES_STEPS_PER_REQUEST`), each one read. */
export const DEPARTURES_STEPS_PER_REQUEST = SETTINGS.departuresStepsPerRequest;
/** Departures one step shows, and the window it is read in (the API's `per_stop` maximum, its default window). */
export const DEPARTURES_STEP_SIZE = SETTINGS.departuresStepSize;
const STEP_READ = { radius_m: SETTINGS.departuresStepRadiusM, limit: SETTINGS.departuresStepLimit, per_stop: SETTINGS.departuresStepPerStop, duration_min: SETTINGS.departuresStepWindowMin } as const;

/**
 * A place page's no-script `?<card>=N` (N 2..99) as `open=<card>:<N>`, or a stop's `?stop=<id>&departures=N`
 * (N 1..`DEPARTURES_STEPS_PER_REQUEST`, the most one request opens) as `open=departures:<N>@<stop>`; null when there is none.
 */
export function placeOpenOf(params: URLSearchParams): string | null {
  for (const id of placePagerCards()) {
    const v = params.get(id);
    if (v !== null && /^(?:[2-9]|[1-9][0-9])$/.test(v)) return `${id}:${v}`;
  }
  const steps = params.get(DEPARTURES_CARD);
  const stop = params.get("stop");
  if (steps !== null && stop !== null && /^[1-9]\d?$/u.test(steps) && Number(steps) <= DEPARTURES_STEPS_PER_REQUEST && STOP_ID.test(stop)) return `${DEPARTURES_CARD}:${steps}@${stop}`;
  return null;
}

/** A departures step asked for: the stop, its point, the last departure shown, the steps already open. */
type DeparturesAsk = { readonly lang: Lang; readonly at: string; readonly stop: string; readonly after: string; readonly steps: number };

/** The public request read, or null when it is malformed (any card but a stop's departures is no request at all). */
function departuresAskOf(params: URLSearchParams): DeparturesAsk | null {
  const lang = params.get("lang") ?? "";
  const at = params.get("at") ?? "";
  const stop = params.get("stop") ?? "";
  const after = params.get("after") ?? "";
  const steps = params.get("steps") ?? "1";
  if (params.get("card") !== DEPARTURES_CARD || !isLang(lang) || !AT.test(at) || !STOP_ID.test(stop) || !AFTER.test(after) || !/^[1-9]\d?$/u.test(steps)) return null;
  if (Number(steps) > DEPARTURES_STEPS_MAX) return null;
  return { lang, at, stop, after, steps: Number(steps) };
}

/** The fold's address for the next step after `after`. */
const departuresMoreOf = (lang: Lang, at: string, stop: string, after: string, steps: number): string =>
  `${CARD_MORE_ROUTE}?card=${DEPARTURES_CARD}&lang=${lang}&at=${encodeURIComponent(at)}&stop=${encodeURIComponent(stop)}&after=${encodeURIComponent(after)}&steps=${String(steps)}`;

/** The page's own address with the stop's first `steps` steps opened (`placeOpenOf`): the fold's no-script link. */
const departuresOpenHref = (stop: string, steps: number): string => `?stop=${encodeURIComponent(stop)}&${DEPARTURES_CARD}=${String(steps)}`;

/**
 * The fold's no-script link: the page with the first `steps` steps opened while one request may open them all
 * (`DEPARTURES_STEPS_PER_REQUEST`); past that, the step's own fragment (one read, noindex, no-store), so no request
 * ever opens more than that many steps.
 */
const noScriptHref = (lang: Lang, at: string, stop: string, after: string, steps: number): string =>
  steps <= DEPARTURES_STEPS_PER_REQUEST ? departuresOpenHref(stop, steps) : departuresMoreOf(lang, at, stop, after, steps);

/**
 * #938 E1: the fold under a stop's departures: the card pager's own `details.pager` (#1061), so the pager's one
 * script loads its step; `data-deps` tells the card refresh (#939) it is a stop's step, not a page of the card.
 * Without a script the opened fold holds a link to the page with this step opened in place (`openDeparturesSteps`),
 * which the script replaces with the step itself.
 */
export function departuresFold(lang: Lang, at: string, stop: string, after: string, steps: number): string {
  const c = BLOCKS_COPY[lang].pager;
  return stepFold(c.more, departuresMoreOf(lang, at, stop, after, steps), noScriptHref(lang, at, stop, after, steps), c);
}

/** A fold of `departuresFold`: its whole markup and its step's address (`data-more`, escaped). */
const FOLD = /<details class="pcard__more pager" data-deps="1" data-more="([^"]*)"[^>]*><summary class="pcard__moresum">[^<]*<\/summary><div class="pcard__morebody">(?:(?!<\/div>)[\s\S])*<\/div><\/details>/gu;

/**
 * #938 E1 without a script: a place page asked with `?stop=<id>&departures=N` (`placeOpenOf`) has that stop's first N
 * steps opened in place, each read as the script reads it (`departuresStep`) and put where its fold stood, in order,
 * the last one's fold (or the end line) closing the list. Only on that address, which is noindex and followed by no crawler (the link is nofollow).
 * A step that does not arrive leaves its fold (and its link) as it was. One request opens at most
 * `DEPARTURES_STEPS_PER_REQUEST` steps (one read each), and none once the request's deadline (`endsAt`) is spent, each
 * read's own deadline cut to what is left.
 */
export async function openDeparturesSteps(html: string, open: string | null | undefined, o: CardMoreOptions): Promise<string> {
  const m = /^departures:([1-9]\d?)@(.+)$/u.exec(open ?? "");
  if (m === null) return html;
  // security review of #200: one request opens at most `DEPARTURES_STEPS_PER_REQUEST` steps, each inside its deadline
  const want = Math.min(Number(m[1]), DEPARTURES_STEPS_PER_REQUEST);
  const stop = m[2]!;
  let out = html;
  for (let step = 1; step <= want; step++) {
    const left = budgetLeft(o.endsAt);
    if (left <= 0) return out;
    let found: { readonly whole: string; readonly ask: DeparturesAsk } | null = null;
    for (const f of out.matchAll(FOLD)) {
      const ask = departuresAskOf(new URLSearchParams(unescapeAttr(f[1]!).split("?")[1] ?? ""));
      if (ask !== null && ask.stop === stop && ask.steps === step) {
        found = { whole: f[0], ask };
        break;
      }
    }
    if (found === null) return out;
    const body = await departuresStep(found.ask, { ...o, timeoutMs: Math.max(1, Math.min(o.timeoutMs, left)) });
    if (body === null || body === "") return out;
    // the step in the fold's place: its rows, then its own fold (the next step) or the end line, as the digest did
    out = out.replace(found.whole, () => body);
  }
  return out;
}

const plannedOf = (x: Readonly<Record<string, unknown>>): string | null => (typeof x["plannedAt"] === "string" && AFTER.test(x["plannedAt"]) ? x["plannedAt"] : null);

/**
 * The last planned instant of a board's rows (the fold's cursor), or null when none is readable. Each is UTC in one
 * fixed shape (`AFTER`), so the order of its characters is the order in time.
 */
export const lastPlannedOf = (raw: readonly Readonly<Record<string, unknown>>[]): string | null =>
  raw
    .map(plannedOf)
    .filter((t): t is string => t !== null)
    .sort(codeUnitOrder)
    .pop() ?? null;

/** `endsAt`: the request's deadline (epoch ms, `locals.budgetEndsAt`); a chain of steps stops when it is spent. */
type CardMoreOptions = { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date; readonly endsAt?: number };

/**
 * One step: the stop's departures after the cursor (at most `DEPARTURES_STEP_SIZE`), then the next fold; or the end of
 * the window; or, at the step limit, the line naming the time it was shown up to. Null when the read fails; "" for a stop the read
 * no longer lists (404).
 */
async function departuresStep(ask: DeparturesAsk, o: CardMoreOptions): Promise<string | null> {
  const r = await readBlock(o.cache, ask.lang, "/v1/stop-boards", { at: ask.at, from: ask.after, ...STEP_READ }, { timeoutMs: o.timeoutMs });
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["stops"])) return null;
  const stop = r.data["stops"].filter(isObj).find((s) => s["stopId"] === ask.stop);
  if (stop === undefined) return "";
  const raw = (Array.isArray(stop["departures"]) ? stop["departures"] : []).filter(isObj).filter((x) => (plannedOf(x) ?? "") > ask.after).slice(0, DEPARTURES_STEP_SIZE);
  const now = o.now?.() ?? new Date();
  const c = BLOCKS_COPY[ask.lang].pager;
  const deps = departuresOf(raw);
  const table = deps.length === 0 ? "" : departuresTable(ask.lang, deps, now);
  const next = lastPlannedOf(raw);
  const until = isObj(r.data["window"]) && typeof r.data["window"]["until"] === "string" ? new Date(r.data["window"]["until"]) : null;
  const end = until === null || Number.isNaN(until.getTime()) ? "" : fill(c.end, { t: berlinWhen(ask.lang, until, now) });
  const after =
    next === null || raw.length === 0
      ? `<p class="pcard__note pager__end">${esc(end)}</p>`
      : ask.steps >= DEPARTURES_STEPS_MAX
        ? `<p class="pcard__note pager__end">${esc(fill(c.limit, { t: berlinWhen(ask.lang, new Date(next), now) }))}</p>`
        : departuresFold(ask.lang, ask.at, ask.stop, next, ask.steps + 1);
  return table + after;
}

/** A motorway card's step asked for (#1061): the page (its road, its exit), the card, the list's length, the first row wanted. */
type MotorwayMoreAsk = { readonly lang: Lang; readonly road: string; readonly exit: string | null; readonly kind: MotorwayFilterKind; readonly n: number; readonly from: number };

/**
 * The motorway step's request read, or null when it is malformed: `from` is a row a fold asks, one past a whole page
 * (13, 25, …), so no other value makes a distinct request for a step no fold links (the digest's `pageFromOf`).
 */
export function motorwayMoreAskOf(params: URLSearchParams, size: number = MOTORWAY_CARD_PAGE_SIZE): MotorwayMoreAsk | null {
  const lang = params.get("lang") ?? "";
  const kind = params.get("card") ?? "";
  const road = params.get("road") ?? "";
  const exit = params.get("exit");
  const n = params.get("n") ?? "";
  const from = params.get("from") ?? "";
  if (!isLang(lang) || !(MOTORWAY_FILTER_KINDS as readonly string[]).includes(kind) || !/^A[1-9][0-9]{0,2}$/u.test(road)) return null;
  if ((exit !== null && !EXIT_SEGMENT.test(exit)) || !/^[1-9][0-9]{0,3}$/u.test(n) || !/^[1-9][0-9]{0,4}$/u.test(from)) return null;
  const f = Number(from);
  if (f <= size || (f - 1) % size !== 0 || f > Number(n)) return null;
  return { lang, road, exit, kind: kind as MotorwayFilterKind, n: Number(n), from: f };
}

/**
 * A motorway card's step: the page's cards written from the API's answers (every row), that card's rows from `from`, and
 * the next fold or the end line. 502 for a page the API did not answer, 404 for a road, exit or card it does not hold,
 * 409 for a list whose length is no longer the one the page was written with.
 */
async function motorwayStep(ask: MotorwayMoreAsk, o: CardMoreOptions): Promise<{ readonly status: number; readonly html: string }> {
  // a fold stands only under a whole list (a card cut by the one read offers the whole list instead): the whole list
  const r = await fetchMotorwayPageFromApi(ask.lang, ask.road, o.cache, { timeoutMs: o.timeoutMs, ...(o.endsAt === undefined ? {} : { endsAt: o.endsAt }), pages: MOTORWAY_PAGER_PAGES_MAX, ...(ask.exit === null ? {} : { segment: ask.exit }) }, o.now);
  if (r.kind === "unavailable") return { status: 502, html: "" };
  if (r.kind !== "page") return { status: 404, html: "" };
  const list = cardRowsOf(r.html, ask.kind);
  if (list === null) return { status: 404, html: "" };
  if (list.rows.length !== ask.n) return { status: 409, html: "" };
  return { status: 200, html: cardStepHtml(ask, ask.kind, list, ask.from) };
}

/** The public route's answer: 200 with the step, 400 for a malformed request (any other card too), 404 for a stop, road or card no longer listed, 409 for a changed list, 502 for a failed read. */
export async function cardMoreRoute(request: Request, o: CardMoreOptions): Promise<Response> {
  const refuse = (status: number): Response => new Response("", { status, headers: CARD_MORE_HEADERS });
  const params = new URL(request.url).searchParams;
  const mw = motorwayMoreAskOf(params);
  if (mw !== null) {
    const step = await motorwayStep(mw, o);
    return step.status === 200 ? new Response(step.html, { status: 200, headers: CARD_MORE_HEADERS }) : refuse(step.status);
  }
  // 2026-12-15: a station board's rows past its read (`features/station/board-more.ts`): one read per open
  const board = boardMoreAskOf(params);
  if (board !== null) {
    const html = await boardStep(board, o);
    if (html === null) return refuse(502);
    return new Response(html, { status: 200, headers: CARD_MORE_HEADERS });
  }
  // a town's speed-check list past the card's read (`blocks/speed-town.ts`): one read per open
  const town = townMoreAskOf(params);
  if (town !== null) {
    const html = await townSpeedStep(town, o);
    return html === null ? refuse(502) : new Response(html, { status: 200, headers: CARD_MORE_HEADERS });
  }
  // the parking card's next rows (`features/place/parking-next.ts`): one read per open
  const parking = parkingAskOf(params);
  if (parking !== null) {
    const html = await parkingStep(parking, o);
    return html === null ? refuse(502) : new Response(html, { status: 200, headers: CARD_MORE_HEADERS });
  }
  const ask = departuresAskOf(params);
  if (ask === null) return refuse(400);
  const html = await departuresStep(ask, o);
  if (html === null) return refuse(502);
  if (html === "") return refuse(404);
  return new Response(html, { status: 200, headers: CARD_MORE_HEADERS });
}

/**
 * The pager's script (#1061): when a `details.pager` opens, its body is filled from its `data-more` fragment; focus
 * moves to the first new entry (a list item, or a departure board's row — #1115 B) and a polite live region says "12 weitere Einträge geladen". A 409 says the list was
 * refreshed and reloads the page; any other failure (#938 B4) keeps every entry already shown, says "Konnte nicht
 * geladen werden …" beside the fold (`data-failed`), closes it and lets the next press ask again — the no-script
 * link stays in its body. Each loaded step tells the consent island `vf:card-more` (card, step), which sends
 * `card_more` only after consent (#938 C5). A filter chip of a card
 * (`.amchips`/`.nbchips`, CSS-only, #901 D6/D7) judges only the entries in the document, so checking one opens every
 * fold of its card, chained, without moving focus: the filter then reads the whole list, never page 1 alone (#1061).
 * It sends nothing else and stores nothing. Minified into `src/generated/inline-scripts.json` (`npm run web:inline`).
 */
export const PAGER_JS = `function say(t) {
  if (!t) return;
  var live = document.getElementById("vf-pager-live");
  if (!live) {
    live = document.createElement("p");
    live.id = "vf-pager-live";
    live.className = "visually-hidden";
    live.setAttribute("aria-live", "polite");
    document.body.appendChild(live);
  }
  live.textContent = "";
  setTimeout(function () { live.textContent = t; }, 50);
}
function load(d) {
  var url = d.getAttribute("data-more");
  if (!url || d.getAttribute("data-state")) return;
  var body = d.querySelector(".pcard__morebody");
  if (!body) return;
  d.setAttribute("data-state", "loading");
  fetch(url, { credentials: "same-origin" }).then(function (r) {
    if (r.status === 409) {
      say(d.getAttribute("data-refreshed"));
      setTimeout(function () { location.reload(); }, C.reload);
      return null;
    }
    if (r.status !== 200) throw new Error(String(r.status));
    return r.text();
  }).then(function (html) {
    if (html === null) return;
    body.innerHTML = html;
    d.setAttribute("data-state", "done");
    if (d.getAttribute("data-all")) openAll(body);
    else {
      // the page's own rows this line kept are shown before the step's: the reader goes on at the first of them
      // (a phone's own first page is shorter; rows a map's mark has shown already, \`is-shown\`, are not new)
      var list = d.previousElementSibling;
      var phone = d.getAttribute("data-loaded-ph") && window.matchMedia && matchMedia("(max-width: 600px)").matches;
      var kept = list && !list.classList.contains("is-shown") ? list.querySelector(phone ? ":scope > .pcard__ph" : ":scope > .pcard__rest") : null;
      var first = kept || body.querySelector("li, tr.pcard__dep");
      if (first) { first.setAttribute("tabindex", "-1"); first.focus(); }
      say(d.getAttribute(phone ? "data-loaded-ph" : "data-loaded"));
    }
    try { document.dispatchEvent(new CustomEvent("vf:loaded")); } catch (e) {}
    var bad = d.nextElementSibling;
    if (bad && bad.classList.contains("pager__failed")) bad.parentNode.removeChild(bad);
    var m = /[?&]card=([a-z]+)/.exec(url);
    var card = d.closest(".pcard");
    try { document.dispatchEvent(new CustomEvent("vf:card-more", { detail: { card: m ? m[1] : "", step: card ? card.querySelectorAll("details.pager[data-state=done]").length : 1 } })); } catch (e) {}
  }).catch(function () {
    d.removeAttribute("data-state");
    var t = d.getAttribute("data-failed");
    if (!t) return;
    var bad = d.nextElementSibling;
    if (!bad || !bad.classList.contains("pager__failed")) {
      bad = document.createElement("p");
      bad.className = "pcard__note pager__failed";
      d.parentNode.insertBefore(bad, d.nextSibling);
    }
    bad.textContent = t;
    d.open = false;
    say(t);
  });
}
function openAll(root) {
  Array.prototype.forEach.call(root.querySelectorAll("details.pager, details.pcard__more--rows"), function (d) { d.setAttribute("data-all", "1"); if (!d.open) d.open = true; });
}
document.addEventListener("change", function (e) {
  var t = e.target;
  if (!t || !t.checked || !t.closest || !t.closest(".amchips, .nbchips")) return;
  var card = t.closest(".pcard");
  if (card) openAll(card);
}, true);
document.addEventListener("toggle", function (e) {
  var d = e.target;
  if (d && d.tagName === "DETAILS" && d.open && d.classList.contains("pager")) load(d);
}, true);`;

/** The pager's script for a page that carries a pager fold. */
/** How long a fold whose card changed under it says so before the page reloads (`WEB_PAGER_RELOAD_MS`). */
const PAGER_RELOAD_MS = SETTINGS.pagerReloadMs;

export function cardPagerScript(): string {
  return `(${INLINE_SCRIPTS.pager})(${JSON.stringify({ reload: PAGER_RELOAD_MS })});`;
}

/** Whether a fragment carries a pager fold of a card's list (a stop's departures fold, #938 E1, is not one). */
export const carriesPager = (html: string): boolean => /class="pcard__more(?: pcard__more--rows)? pager"(?! data-deps)/u.test(html);

/**
 * #938 E1: whether a fragment carries the "more" fold under a stop's departures. The pager script loads it, but only a
 * place PAGE carries the script for it alone (`PlaceBlock`): the home's script count stays what it was (#404), and
 * there the fold's no-script link opens the place page with the stop's next step in place.
 */
export const carriesDeparturesFold = (html: string): boolean => html.includes('class="pcard__more pager" data-deps="1"');
