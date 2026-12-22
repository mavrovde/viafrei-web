/**
 * One fuel station's page (#1076) and its price block from viafrei-api, written in the main
 * app's fuel page fragment contract (`renderFuelPage` in its digest), so `energyHeadOf` and `EnergyPage.astro` render it
 * unchanged: the root carries the head (`data-kind`, `data-slug`, `data-h1`, `data-title`, `data-description`,
 * `data-name`, `data-robots`, `data-street`, `data-postcode`, `data-city`), then the prices slot (filled by the page's
 * script from `/fragment/fuel-station` for a person's view only, #1076), the lead, the facts (address, open around the
 * clock, town, Land, nearest junction), the link to the national prices and the sources.
 *
 * The reads:
 *   - `getFuelStation` by the page's slug (`getFuelStation.fuelId` takes it since the release-A contract), with
 *     `FuelStationData.slug`. Its 404 is the 404 page (`keyNotFound`); another slug in the answer is the gone page (410), never a 301.
 *   - `describeLocation` at the station's point: the town (its place page), the Land, the nearest junction, each
 *     credited to the family the answer names for it, as the charging page reads them.
 * The page itself shows no price: the prices are a person's request (`fuelStationApiRoute`), behind the same gate.
 */
import { esc, landNameOf } from "@viafrei/design";
import { mapSearchLink } from "./map-app.js";
import type { ApiCache } from "../api/cache.js";
import { apiLangOf } from "../api/client.js";
import { keyNotFound } from "../api/pending-operations.js";
import { metaOf, type Attribution } from "../home/germany-now.js";
import { askRefresh, fillCounter, fillOf, FUEL_FILL_HEAD_STEPS, FUEL_FILL_MIN_MS, FUEL_FILL_POLLS_SEEN, FUEL_REFRESH_BG_MS, personAsks, type PostLike, type RefreshTarget } from "../lib/fuel-refresh.js";
import { fuelAnswer, refillOf } from "../lib/fuel-fragment.js";
import { energyHeadOf, type EnergyPageAnswer } from "../lib/energy-page.js";
import { AGENT_CLASS_HEADER } from "../lib/agent-class.js";
import { energyPath, isEnergySlug } from "../site/energy.js";
import { motorwayExitPath } from "../site/motorways.js";
import { pathFor, type Lang } from "../site/pages.js";
import { placePath } from "../site/places.js";
import { exitSlug } from "../site/slug.js";
import { STATES, statePath } from "../site/states.js";
import { isLang } from "../i18n/index.js";
import { berlinWhen, contextOf, creditsOf, sourcesFoot, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { fuelHead } from "./heads.js";
import { areaLabelOf, CHARGING_NEAR_PATH, chargingCardQuery, ENERGY_ALTERNATIVES_SHOWN, LOCATION_PATH, nearItem, nearOf, nearSitesOf, whereaboutsOf, type NearSite, type Whereabouts } from "./charging-page.js";
import { PLACE_CARDS_BUNDLE, placeCardsArea, readObjectCardsBundle, type readPlaceCardsBundle } from "./place-cards.js";
import { cardsLater, cardsLaterArea } from "../lib/place-cards-later.js";
import type { ObjectArea } from "../lib/object-area.js";
import { addressText, distanceText, gemeindeOf, priceText, rulingLinesOf } from "./place-fuel.js";

/** The pump's rows (the main app's `FUEL_GRADE_ORDER`, as the place card's columns). */
const GRADE_ORDER = ["e5", "e10", "diesel"] as const;
type Grade = (typeof GRADE_ORDER)[number];
const isGrade = (g: unknown): g is Grade => typeof g === "string" && (GRADE_ORDER as readonly string[]).includes(g);

export const FUEL_STATION_API_PATH = "/v1/fuel-options/{fuelId}" as const;
/** The prices slot's root class (the main app's `renderFuelPrices`). */
export const FUEL_PRICES_ROOT = "fuel-station";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const noTranslate = (s: string): string => `<span translate="no">${esc(s)}</span>`;
const link = (href: string, text: string): string => `<a href="${esc(href)}" translate="no">${esc(text)}</a>`;

export type FuelPagePrice = { readonly fuel: Grade; readonly priceEur: number; readonly reportedAt: Date };
export type FuelPageStation = {
  readonly id: string;
  readonly slug: string | null;
  readonly name: string;
  readonly brand: string | null;
  readonly street: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly wholeDay: boolean;
  readonly closed: boolean;
  readonly prices: readonly FuelPagePrice[];
  readonly family: string | null;
};

/** The station of a `getFuelStation` answer; null for another shape. */
export function fuelStationOf(data: unknown): FuelPageStation | null {
  if (!isObj(data) || typeof data["id"] !== "string" || !Array.isArray(data["prices"])) return null;
  const a = isObj(data["address"]) ? data["address"] : {};
  const loc = isObj(data["location"]) ? data["location"] : {};
  const name = str(data["name"]) ?? str(data["brand"]);
  if (name === null) return null;
  const prices = data["prices"].flatMap((p): FuelPagePrice[] => {
    if (!isObj(p) || !isGrade(p["fuel"]) || num(p["priceEur"]) === null || typeof p["reportedAt"] !== "string" || Number.isNaN(Date.parse(p["reportedAt"]))) return [];
    return [{ fuel: p["fuel"], priceEur: p["priceEur"] as number, reportedAt: new Date(p["reportedAt"]) }];
  });
  const slug = str(data["slug"]);
  const street = [str(a["street"]), str(a["number"])].filter((x) => x !== null).join(" ");
  const postcode = str(a["postcode"]);
  return {
    id: data["id"],
    slug: slug !== null && isEnergySlug(slug) ? slug : null,
    name,
    brand: str(data["brand"]),
    street: street === "" ? null : street,
    postcode: postcode !== null && /^\d{5}$/u.test(postcode) ? postcode : null,
    city: str(a["place"]),
    lat: num(loc["lat"]),
    lon: num(loc["lon"]),
    wholeDay: data["aroundTheClock"] === true,
    closed: data["openingState"] === "closed",
    prices,
    family: str(data["sourceFamily"]),
  };
}

const addressOf = (s: FuelPageStation): string | null => {
  const t = addressText({ street: s.street, number: null, postcode: s.postcode, place: s.city });
  return t === "" ? null : t;
};

function factsOf(lang: Lang, s: FuelPageStation, w: Whereabouts): { readonly facts: readonly string[]; readonly used: readonly (string | null)[] } {
  const e = BLOCKS_COPY[lang].energy;
  const address = addressOf(s);
  const facts = [`<li>${esc(e.address)}: ${address === null ? "–" : `${noTranslate(address)} · ${mapSearchLink(lang, address)}`}</li>`, ...(s.wholeDay ? [`<li>${esc(e.wholeDay)}</li>`] : [])];
  const used: (string | null)[] = [];
  if (w.town !== null) {
    facts.push(`<li>${esc(e.town)}: ${w.town.slug === null ? noTranslate(w.town.name) : link(placePath(lang, w.town.slug), w.town.name)}</li>`);
    used.push(w.town.family);
  }
  const land = w.land === null ? undefined : STATES[Number(w.land.code) - 1];
  const landName = w.land === null ? null : landNameOf(lang, w.land.code);
  if (land !== undefined && landName !== null) {
    facts.push(`<li>${esc(e.land)}: ${link(statePath(lang, land.slug), landName)}</li>`);
    used.push(w.land?.family ?? null);
  }
  if (w.exit !== null) {
    const label = `${w.exit.road} ${w.exit.number === null ? "" : `${w.exit.number} `}${w.exit.name}`;
    facts.push(`<li>${esc(e.exit)}: ${link(motorwayExitPath(lang, w.exit.road, exitSlug({ no: w.exit.number, name: w.exit.name })), label)} <span class="energypage__dist">${esc(distanceText(lang, w.exit.metres))}</span></li>`);
    used.push(w.exit.family);
  }
  return { facts, used };
}

/** A charging site the page names, with its feed's line. */
type NamedSite = { readonly site: NearSite; readonly line: Attribution };

/** The charging sites nearby the page names: the charging card's rows within reach whose feed's line the answer carries, at most `ENERGY_ALTERNATIVES_SHOWN`. */
function nearNamed(nearRead: BlockRead | null): readonly NamedSite[] {
  if (nearRead === null) return [];
  const families = new Map<string, Attribution>(nearRead.meta.attribution.map((a) => [a.family, a] as const));
  return nearSitesOf(nearRead.data, null).flatMap((site) => {
    const line = families.get(site.family);
    return line === undefined ? [] : [{ site, line }];
  }).slice(0, ENERGY_ALTERNATIVES_SHOWN);
}

/** The page's credit lines: the station's own line (who names it), the gazetteer's lines the facts used and the nearby sites' own, once each. */
function pageLines(s: FuelPageStation, station: BlockRead, location: BlockRead | null, used: readonly (string | null)[], near: readonly NamedSite[]): Attribution[] {
  const lines = new Map<string, Attribution>();
  for (const a of station.meta.attribution) if (a.family === s.family) lines.set(a.family, a);
  for (const a of location?.meta.attribution ?? []) if (used.includes(a.family)) lines.set(a.family, a);
  for (const n of near) lines.set(n.site.family, n.line);
  return [...lines.values()];
}

const dataAttr = (name: string, v: string | null): string => (v === null ? "" : ` data-${name}="${esc(v)}"`);

/**
 * The page's fragment: the head on the root, the prices slot, the charging sites nearby (`near`, the charging card's
 * rows within `ENERGY_NEAR_M`: each a link to its page, only those whose feed's line the answer carries, each line in
 * the sources), the lead, the facts and the sources. Production's fuel page names them (0.11.7, #1167 S3).
 */
export function renderFuelPage(lang: Lang, slug: string, station: BlockRead, s: FuelPageStation, location: BlockRead | null, nearRead: BlockRead | null = null): string {
  const e = BLOCKS_COPY[lang].energy;
  const w = location === null ? { town: null, land: null, exit: null } : whereaboutsOf(location.data);
  // the search head (`heads.ts`): the name, the street and the record's own town (never the whereabouts', a read that
  // can fail); around the clock from the record only
  const { title, description } = fuelHead(lang, { who: s.name, own: null, street: s.street, postcode: s.postcode, town: s.city }, s.wholeDay);
  const { facts, used } = factsOf(lang, s, w);
  const slot =
    `<div class="energypage__prices" data-station="${esc(slug)}"><h2>${esc(e.prices)}</h2>` +
    `<p class="energypage__pricesjs">${esc(e.noScript)}</p>` +
    `<p class="energypage__pricesloading" hidden>${esc(e.loading)}</p>` +
    `<p class="energypage__pricesfailed" hidden>${esc(e.failed)}</p>` +
    `<div class="energypage__pricesout"></div></div>`;
  const near = nearNamed(nearRead);
  const nearList = near.length === 0 ? "" : `<h2>${esc(e.nearCharging)}</h2><ul class="energypage__near">${near.map((n) => nearItem(lang, n.site)).join("")}</ul>`;
  const credits = creditsOf({ ...contextOf(lang, station), meta: { ...station.meta, notes: { condition: [], purpose: [] }, notesByFamily: {} } }, pageLines(s, station, location, used, near));
  const head =
    ` data-kind="fuel" data-slug="${esc(slug)}"` +
    ` data-h1="${esc(s.name)}" data-title="${esc(title)}" data-description="${esc(description)}" data-name="${esc(s.name)}"` +
    ` data-robots="index, follow, noarchive"` +
    dataAttr("street", s.street) +
    dataAttr("postcode", s.postcode) +
    dataAttr("city", s.city) +
    // owner 2026-12-21: the station's point for its GasStation graph (name, address and geo; never a price)
    dataAttr("lat", s.lat === null ? null : s.lat.toFixed(5)) +
    dataAttr("lon", s.lon === null ? null : s.lon.toFixed(5));
  // 0.11.7's first block: the address with its map search and "open around the clock", before the prices
  const own = addressOf(s);
  const first = [own === null ? null : `${noTranslate(own)} · ${mapSearchLink(lang, own)}`, s.wholeDay ? esc(e.wholeDay) : null].filter((x): x is string => x !== null);
  return (
    `<section class="energypage energypage--fuel" id="energypage"${head}>` +
    (first.length === 0 ? "" : `<div class="pagefirst" id="page-first"><p class="energypage__first">${first.join(" · ")}</p></div><!--/page-first-->`) +
    slot +
    nearList +
    `<p class="lead">${esc(e.fuelLead)}</p>` +
    `<ul class="energypage__facts">${facts.join("")}</ul>` +
    `<p class="energypage__all"><a href="${esc(pathFor("fuel", lang))}">${esc(e.allFuel)}</a></p>` +
    `<h2>${esc(e.sources)}</h2><div class="energypage__sources">${sourcesFoot(lang, credits)}</div>` +
    `</section>`
  );
}

type Answer = Awaited<ReturnType<ApiCache["get"]>>;
const blockOf = (answer: Answer): BlockRead | null => {
  if (answer.state !== "fresh" && answer.state !== "stale") return null;
  const meta = metaOf(answer.envelope.meta);
  return meta === null ? null : { data: answer.envelope.data, meta, heldMs: answer.ageMs, stale: answer.state === "stale" };
};

export type FuelStationRead =
  | { readonly kind: "ok"; readonly read: BlockRead; readonly station: FuelPageStation }
  | { readonly kind: "missing" }
  /** The API answers the station under another slug: this address is an older one, gone for good. */
  | { readonly kind: "gone" }
  | { readonly kind: "failed" };

/** The station by its page's slug: its 404 is no page; an answer under another slug is an older address, gone (only the current slug is a page). */
export async function readFuelStation(cache: ApiCache, lang: Lang, slug: string, o: { readonly timeoutMs?: number } = {}): Promise<FuelStationRead> {
  if (!isEnergySlug(slug)) return { kind: "missing" };
  const answer = await cache.get<unknown>(FUEL_STATION_API_PATH, { fuelId: slug }, { apiLang: apiLangOf(lang), first: true, ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }) });
  if (answer.state === "not-found") return keyNotFound("getFuelStation") === "missing" ? { kind: "missing" } : { kind: "failed" };
  const read = blockOf(answer);
  const station = read === null ? null : fuelStationOf(read.data);
  if (read === null || station === null) return { kind: "failed" };
  if (station.slug !== null && station.slug !== slug) return { kind: "gone" };
  return { kind: "ok", read, station };
}

/** The fuel station's page from the API: the page, the 404 page, the gone page for an answer under another slug (410, never a 301) or a 503, with its around block (#1188). */
export async function resolveFuelPageFromApi(lang: Lang, raw: string, api: { readonly cache: ApiCache; readonly timeoutMs?: number; readonly cardsBundle?: boolean }): Promise<EnergyPageAnswer> {
  const r = await readFuelStation(api.cache, lang, raw, api);
  if (r.kind === "missing") return { kind: "missing" };
  if (r.kind === "failed") return { kind: "unavailable" };
  if (r.kind === "gone") return { kind: "gone" };
  const at = pointOf(r.station);
  if (at === null) {
    const html = renderFuelPage(lang, raw, r.read, r.station, null, null);
    return { kind: "page", slug: raw, path: energyPath("fuel", lang, raw), head: energyHeadOf(html, "fuel", raw), area: { kind: "none" } };
  }
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  // owner 2026-12-21: anyone but a verified crawler gets the cards in the browser (`lib/place-cards-later.ts`): no bundle here
  const later = cardsLater();
  // the sites nearby need the station's point alone: without the bundle (a person's page, or the single reads) they are
  // read beside the whereabouts, one stage, not after it (2026-12-22: the page's reads ran station, whereabouts, nearby)
  const nearBeside = later || !(api.cardsBundle ?? PLACE_CARDS_BUNDLE) ? nearReadOf(api.cache, lang, at, undefined, t) : undefined;
  // awaited below; a rejection before then is that await's
  nearBeside?.catch(() => undefined);
  const location = blockOf(await api.cache.get<unknown, typeof LOCATION_PATH>(LOCATION_PATH, { at }, { apiLang: apiLangOf(lang), ...t }));
  // #1188: the around block — the place cards of the station's point, headed by its brand (else name), street and town,
  // as the charging page heads its own; the point's Gemeinde is the whereabouts already read, never asked twice
  const town = location === null ? null : (whereaboutsOf(location.data).town?.name ?? null);
  const place = location === null ? null : gemeindeOf(location.data, { nearest: true });
  const label = areaLabelOf({ operator: r.station.brand, name: r.station.name, street: r.station.street }, town, raw);
  // the bundle takes two values of the whereabouts (the Gemeinde's slug: its neighbouring towns card; its name: the road
  // card's place and the zone's entry), so it is read after them
  const reads = later ? undefined : await cardsBundleOf(api, lang, at, place, t);
  const nearRead = nearBeside === undefined ? await nearReadOf(api.cache, lang, at, reads, t) : await nearBeside;
  const html = renderFuelPage(lang, raw, r.read, r.station, location, nearRead);
  const area: ObjectArea = later ? await cardsLaterArea({ lang, kind: "fuel", at, label }, place) : await placeCardsArea(api.cache, lang, at, label, { place, ...t, ...(reads === undefined ? {} : { reads }) });
  return { kind: "page", slug: raw, path: energyPath("fuel", lang, raw), head: energyHeadOf(html, "fuel", raw), area };
}

/** The station's point as the API's `at` asks it, or null when the station has none. */
const pointOf = (s: FuelPageStation): string | null => (s.lat === null || s.lon === null ? null : `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`);

type ReadTimeout = { readonly timeoutMs?: number };
type CardsBundle = Awaited<ReturnType<typeof readPlaceCardsBundle>>;

/** Bundled (`cardsBundle`), the cards are one read for the point's Gemeinde, as the exit and station pages ask them; card by card, none here. */
async function cardsBundleOf(api: { readonly cache: ApiCache; readonly cardsBundle?: boolean }, lang: Lang, at: string, place: { readonly slug: string; readonly label: string } | null, t: ReadTimeout): Promise<CardsBundle | undefined> {
  if (!(api.cardsBundle ?? PLACE_CARDS_BUNDLE)) return undefined;
  return readObjectCardsBundle(api.cache, lang, at, { ...t, ...(place === null ? {} : { placeId: place.slug, town: place.label }) });
}

/** The charging sites nearby: the charging card's rows — bundled, the cards' own answer; else the card's same read, one cached answer for both. */
async function nearReadOf(cache: ApiCache, lang: Lang, at: string, reads: CardsBundle | undefined, t: ReadTimeout): Promise<BlockRead | null> {
  if (reads !== undefined) return nearOf(reads.charging);
  const card = blockOf(await cache.get<unknown, typeof CHARGING_NEAR_PATH>(CHARGING_NEAR_PATH, chargingCardQuery(at), { apiLang: apiLangOf(lang), ...t }));
  return nearOf(card);
}

/** The price block (the main app's `renderFuelPrices`): one row per grade, its price and when it was reported, and the ruling's line with its note. */
export function renderFuelPrices(lang: Lang, read: BlockRead, s: FuelPageStation, now: Date): string | null {
  const tk = rulingLinesOf(read.meta);
  if (tk === null) return null;
  const c = BLOCKS_COPY[lang].fuel;
  const root = `<div class="${FUEL_PRICES_ROOT}">`;
  if (s.closed) return `${root}<p class="pcard__fuelstate">${esc(c.closed)}</p></div>`;
  const rows = GRADE_ORDER.flatMap((g) => {
    const p = s.prices.find((x) => x.fuel === g);
    if (p === undefined) return [];
    const text = priceText(lang, p.priceEur);
    return [`<tr><th scope="row">${esc(c.grades[g])}</th><td><span class="fuelst__price num">${esc(text)}</span> <span class="fuelst__seen">${esc(fill(c.seen, { t: berlinWhen(lang, p.reportedAt, now) }))}</span></td></tr>`];
  });
  const ctx = contextOf(lang, read);
  const fuelCtx = { ...ctx, meta: { ...ctx.meta, language: "de", notesByFamily: Object.keys(ctx.meta.notesByFamily).length > 0 ? ctx.meta.notesByFamily : { tankerkoenig: ctx.meta.notes } } };
  const table = rows.length === 0 ? `<p class="pcard__fuelstate">${esc(c.noPrice)}</p>` : `<table class="fuelst"><caption>${esc(fill(c.caption, { u: c.unit }))}</caption><tbody>${rows.join("")}</tbody></table>`;
  return `${root}${table}<footer class="pcard__foot">${sourcesFoot(lang, creditsOf(fuelCtx, [tk]))}</footer></div>`;
}

/**
 * `GET /fragment/fuel-station?station=<slug>&lang=<l>` on the API path: 404 for a malformed request, the sentence with
 * no read for a request that is not a person's view (#1076 (c)), 502 when the station could not be read or its answer
 * carries no ruling line, else 200 with the price block. Never kept (`FUEL_FRAGMENT_HEADERS`).
 */
export async function fuelStationApiRoute(req: Request, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date; readonly refreshUrl?: RefreshTarget | undefined; readonly refreshFetch?: PostLike }): Promise<Response> {
  const url = new URL(req.url);
  const slug = url.searchParams.get("station") ?? "";
  const lang = url.searchParams.get("lang") ?? "";
  if (!isEnergySlug(slug) || !isLang(lang)) return fuelAnswer(404, "");
  const person = (req.headers.get(AGENT_CLASS_HEADER) ?? "").trim() === "" && personAsks({ method: req.method, headers: req.headers, url: req.url }, "fragment");
  if (!person) return fuelAnswer(200, `<div class="${FUEL_PRICES_ROOT}"><p class="pcard__note">${esc(BLOCKS_COPY[lang].fuel.viewOnly)}</p></div>`);
  const r = await readFuelStation(o.cache, lang, slug, { timeoutMs: o.timeoutMs });
  // the prices of the page's own slug only: an older address is no station of its own
  if (r.kind === "missing" || r.kind === "gone") return fuelAnswer(404, "");
  if (r.kind !== "ok") return fuelAnswer(502, "");
  const html = renderFuelPrices(lang, r.read, r.station, o.now?.() ?? new Date());
  if (html === null) return fuelAnswer(502, "");
  // #712: a person's view asks the site door about the station's point; a refresh still pending in the queue is
  // wrapped to be re-read (`data-vf-refill`) until it settles
  const { lat, lon } = r.station;
  if (lat === null || lon === null) return fuelAnswer(200, html);
  const note = await askRefresh(`pt:${lat.toFixed(5)},${lon.toFixed(5)}`, { url: o.refreshUrl, timeoutMs: FUEL_REFRESH_BG_MS, ...(o.refreshFetch === undefined ? {} : { fetchImpl: o.refreshFetch }) });
  const polls = fillCounter(Number(url.searchParams.get("polls") ?? "0"), FUEL_FILL_POLLS_SEEN);
  const head = fillCounter(Number(url.searchParams.get("head") ?? "0"), FUEL_FILL_HEAD_STEPS);
  const next = fillOf(note, polls > 0 ? "fill" : "page", polls, head);
  return fuelAnswer(200, next === null ? html : refillOf(FUEL_PRICES_ROOT, html, next.delayMs ?? FUEL_FILL_MIN_MS, next.polls, next.head));
}
