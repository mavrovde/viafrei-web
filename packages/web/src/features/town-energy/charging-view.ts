/**
 * The charging of a town as its page shows it: what we know there, the cheapest of each class of power, the nearest and
 * the strongest sites; in a small town one list of all of them.
 *
 * On prices (data steward, 2026-12-30): they are compared within a class of power, as the API compares them and by no rule
 * of our own. A list says beside it what it holds, of which day, and how many of the points publish a price at all. A
 * price the API does not compare stands apart, with the reason, and is never called cheap. Each price stands as published,
 * with its fees and its date; where we compare another figure, that one stands above it with what we added.
 */
import { esc } from "@viafrei/design";
import { money } from "../../blocks/charging-prices.js";
import { atOf, type BlockRead, contextOf, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { pagedRows } from "../../lib/card-rows.js";
import { dayInSentence } from "../../lib/dates.js";
import { madeOf } from "../../lib/sources-line.js";
import { creditsOf } from "../../shared/credit-lines.js";
import { isObj, num, objs } from "../../shared/json.js";
import { intl } from "../../shared/moments.js";
import { energyPath } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import { addressOf } from "../charging/address.js";
import { chargingBlockHtml, chargingMapPart } from "../charging/block.js";
import { kwText } from "../charging/power.js";
import { type Site, siteOf } from "../charging/site.js";
import { lead, note } from "../place/card.js";
import { footLines } from "../place/parts.js";
import { energyCard, plainList, townsCredit } from "./card.js";
import type { ClassPrices, TownArea, TownCharging } from "./charging-read.js";
import { isNotCompared, type NotCompared, type PowerClassKey } from "./rules.js";
import { TOWN_ENERGY_WORDS } from "./words.js";

type Row = Readonly<Record<string, unknown>>;
/** A site the page links: its name and its page's slug. */
export type ListedSite = { readonly name: string; readonly slug: string };
type Card = { readonly html: string; readonly sites: readonly Site[] };

const rowsOf = (r: BlockRead): readonly Row[] => objs(r.data);
const sitesOf = (rows: readonly Row[]): readonly { readonly x: Row; readonly site: Site }[] =>
  rows.flatMap((x) => {
    const site = siteOf(x);
    return site === null ? [] : [{ x, site }];
  });

/** One site's entry, `above` before its block. */
function entry(lang: Lang, x: Row, site: Site, now: Date, above = ""): string {
  const metres = num(x["distanceM"]);
  const where = `${metres === null ? "" : esc(distanceText(lang, metres))}${chargingMapPart(lang, site)}`;
  return `<li>${above}${chargingBlockHtml(lang, site, now, where, site.slug === null ? null : energyPath("charging", lang, site.slug))}</li>`;
}
const listHtml = (lang: Lang, items: readonly string[]): string => pagedRows(lang, items, '<ul class="pcard__list">');

/** A card of sites in one order, `of` how many the town has. */
function sitesCard(lang: Lang, id: string, title: string, r: BlockRead, rows: readonly Row[], of: number): Card {
  const now = atOf(r);
  const sites = sitesOf(rows);
  const some = sites.length < of ? note(fill(TOWN_ENERGY_WORDS[lang].listed, { n: intl(lang, sites.length), m: intl(lang, of) })) : "";
  const html = energyCard(id, title, listHtml(lang, sites.map(({ x, site }) => entry(lang, x, site, now))) + some + staleHtml(lang, r, now), footLines(lang, r, sites.map(({ x }) => x), false));
  return { html, sites: sites.map(({ site }) => site) };
}

// ---------------------------------------------------------------- prices

/** The site with the prices of its point `i` alone: a list names the price it is in order of, never another point's. */
const withPriceOf = (site: Site, i: number): Site => ({ ...site, points: site.points.map((p, k) => (k === i ? p : { ...p, prices: null })) });

const comparedText = (lang: Lang, perKwh: number): string => fill(TOWN_ENERGY_WORDS[lang].charging.compared, { p: money(lang, Math.round(perKwh * 10_000) / 10_000, "EUR") });
const vatText = (lang: Lang, percent: number): string => fill(TOWN_ENERGY_WORDS[lang].charging.vatOurs, { vat: String(percent) });

type Priced = { readonly x: Row; readonly site: Site; readonly perKwh: number; readonly above: string };
/** A site whose price the API compares (`bestPrice`), with what we added to the published one; null for any other. */
function pricedOf(lang: Lang, area: TownArea, x: Row, site: Site): Priced | null {
  const best = x["bestPrice"];
  const published = isObj(best) ? best["published"] : null;
  const perKwh = isObj(best) ? num(best["perKwh"]) : null;
  if (!isObj(best) || !isObj(published) || perKwh === null) return null;
  const points = objs(x["chargePoints"]);
  const i = points.findIndex((p) => p["id"] === best["chargePointId"]);
  if (i === -1) return null;
  const session = isObj(points[i]?.["prices"]) ? (points[i]["prices"] as Row)["perSession"] : null;
  const added = [
    ...(best["vatAddedByUs"] === true ? [vatText(lang, num(published["taxRate"]) ?? area.comparison.vatPercent)] : []),
    ...(isObj(session) && (num(session["amount"]) ?? 0) > 0 ? [fill(TOWN_ENERGY_WORDS[lang].charging.feeSpread, { kwh: String(area.comparison.kwh) })] : []),
  ];
  const above = added.length === 0 ? "" : `<div class="evst__data"><strong>${esc(comparedText(lang, perKwh))}</strong> (${esc(added.join(", "))})</div>`;
  return { x, site: withPriceOf(site, i), perKwh, above };
}

/** A site none of whose prices of the class is compared: the first point's that says why; null when there is nothing to say. */
function setAside(k: PowerClassKey, x: Row, site: Site): { readonly x: Row; readonly site: Site; readonly why: NotCompared } | null {
  for (const [i, p] of objs(x["chargePoints"]).entries()) {
    const ranking = p["ranking"];
    if (!isObj(ranking) || ranking["powerClass"] !== k) continue;
    const why = ranking["reason"];
    if (isNotCompared(why) && site.points[i]?.prices != null) return { x, site: withPriceOf(site, i), why };
  }
  return null;
}

/** The share of a class's points with a price, in whole percent: never nought beside a price, never all while one has none. */
const shareOf = (p: ClassPrices): number => Math.min(99, Math.max(1, Math.round((100 * p.priced) / p.points)));

/** The lowest price of a class with what it was made of, and the steward's sentence on a list of prices. */
function saidOf(lang: Lang, area: TownArea, prices: ClassPrices, lowest: NonNullable<ClassPrices["lowest"]>, share: string): string {
  const c = TOWN_ENERGY_WORDS[lang].charging;
  // the API names no fee of this price, and its row may not be in the list: that one may be in it is always said
  const made = [...(lowest.vatAddedByUs ? [vatText(lang, area.comparison.vatPercent)] : []), fill(c.feeIn, { kwh: String(area.comparison.kwh) })];
  const sentence = [fill(c.first, { class: c.class[prices.powerClass], date: dayInSentence(new Date(lowest.updatedAt), lang, true) }), share, c.last];
  return `<p class="pcard__lead"><strong>${esc(comparedText(lang, lowest.perKwh))}</strong> (${esc(made.join("; "))})</p>${note(sentence.join(" "))}`;
}

type SetAside = NonNullable<ReturnType<typeof setAside>>;
/** The sites whose price is not compared, each under its reason; `head`: what stands above them. */
function asideList(lang: Lang, area: TownArea, aside: readonly SetAside[], now: Date, head: string): string {
  if (aside.length === 0) return "";
  const { reasons } = TOWN_ENERGY_WORDS[lang].charging;
  const reason = (why: NotCompared): string => `<div class="evst__data">${esc(fill(reasons[why], { days: String(area.comparison.maxAgeDays) }))}</div>`;
  return head + listHtml(lang, aside.map((p) => entry(lang, p.x, p.site, now, reason(p.why))));
}

/** The compared sites, the cheapest first, and why the lowest price may not be the first of them. */
function comparedList(lang: Lang, compared: readonly Priced[], lowest: ClassPrices["lowest"], now: Date): string {
  const [top] = compared;
  if (top === undefined) return "";
  const busy = lowest !== null && top.perKwh > lowest.perKwh ? note(TOWN_ENERGY_WORDS[lang].charging.busy) : "";
  return listHtml(lang, compared.map((p) => entry(lang, p.x, p.site, now, p.above))) + busy;
}

function cheapestCard(lang: Lang, area: TownArea, prices: ClassPrices, r: BlockRead | null): Card {
  const c = TOWN_ENERGY_WORDS[lang].charging;
  const { powerClass, lowest } = prices;
  const id = `cheapest-${powerClass.replaceAll("_", "-")}`;
  const title = lowest === null ? `${c.notCompared}: ${c.class[powerClass]}` : fill(c.cheapest, { class: c.class[powerClass] });
  if (r === null) return { html: energyCard(id, title, lead(BLOCKS_COPY[lang].place.error)), sites: [] };
  const now = atOf(r);
  const sites = sitesOf(rowsOf(r));
  const compared = sites.flatMap(({ x, site }) => pricedOf(lang, area, x, site) ?? []);
  const inList = new Set(compared.map((p) => p.x));
  const aside = sites.filter(({ x }) => !inList.has(x)).flatMap(({ x, site }) => setAside(powerClass, x, site) ?? []);
  const share = prices.priced < prices.points ? fill(c.share, { p: String(shareOf(prices)) }) : c.shareAll;
  const said = lowest === null ? "" : saidOf(lang, area, prices, lowest, share);
  const asideHead = lowest === null ? note(share) : `<h3 class="pcard__subhead">${esc(c.notCompared)}</h3>`;
  const shown = [...compared, ...aside];
  const body = said + comparedList(lang, compared, lowest, now) + asideList(lang, area, aside, now, asideHead) + staleHtml(lang, r, now);
  const foot = footLines(lang, r, shown.map((p) => p.x), false, null, lowest === null ? [] : [lowest.sourceFamily]);
  return { html: energyCard(id, title, body, foot), sites: shown.map((p) => p.site) };
}

// ---------------------------------------------------------------- the page

/** What we know in the town: its sites and points, the highest power, those open at all hours, and the classes without a price. */
function townCard(lang: Lang, town: string, t: TownCharging): string {
  const c = TOWN_ENERGY_WORDS[lang].charging;
  const { area, strongest } = t;
  const unpriced = area.prices.filter((p) => p.points > 0 && p.priced === 0).map((p) => c.class[p.powerClass]);
  const figures = [
    fill(c.points, { n: intl(lang, area.points) }),
    ...(area.maxPowerKw === null ? [] : [fill(c.power, { kw: kwText(lang, area.maxPowerKw) })]),
    ...(area.openAroundTheClock === 0 ? [] : [fill(c.open, { n: intl(lang, area.openAroundTheClock) })]),
    ...(unpriced.length === 0 ? [] : [fill(c.noPrice, { list: unpriced.join(", ") })]),
  ];
  const sources = new Set(area.sourceFamilies);
  // the figures are made of the sites' sources; the town's name and the centre distances are measured from are the register's
  const credits = madeOf(creditsOf(contextOf(lang, strongest), strongest.meta.attribution.filter((a) => sources.has(a.family)))) + townsCredit(lang);
  return energyCard("known", fill(c.known, { town, n: intl(lang, area.sites) }), plainList(figures.map((x) => esc(x))) + (area.leavesOut ? note(c.leavesOut) : ""), credits);
}

/** The nearest first; a site without a distance last. */
const byDistance = (rows: readonly Row[]): readonly Row[] => [...rows].sort((a, b) => (num(a["distanceM"]) ?? Infinity) - (num(b["distanceM"]) ?? Infinity));

function placeCards(lang: Lang, t: TownCharging): readonly Card[] {
  const c = TOWN_ENERGY_WORDS[lang].charging;
  const { sites } = t.area;
  if (t.whole) return [sitesCard(lang, "all", c.every, t.strongest, byDistance(rowsOf(t.strongest)), sites)];
  const nearest: Card = t.nearest == null ? { html: energyCard("nearest", c.nearest, lead(BLOCKS_COPY[lang].place.error)), sites: [] } : sitesCard(lang, "nearest", c.nearest, t.nearest, rowsOf(t.nearest), sites);
  return [nearest, sitesCard(lang, "strongest", c.strongest, t.strongest, rowsOf(t.strongest), sites)];
}

const siteName = (s: Site): string | null => s.name ?? s.operator ?? addressOf(s.street, s.number, s.city);
/** The sites with a page, each once, in the order the page names them. */
function linkedOf(cards: readonly Card[]): readonly ListedSite[] {
  const bySlug = new Map<string, string>();
  for (const s of cards.flatMap((c) => c.sites)) {
    const name = siteName(s);
    if (s.slug !== null && name !== null && !bySlug.has(s.slug)) bySlug.set(s.slug, name);
  }
  return [...bySlug].map(([slug, name]) => ({ slug, name }));
}

/** The page's cards, and the sites they link. */
export function townChargingHtml(lang: Lang, town: string, t: TownCharging): { readonly html: string; readonly sites: readonly ListedSite[] } {
  const cards = [...t.cheapest.map(({ prices, read }) => cheapestCard(lang, t.area, prices, read)), ...placeCards(lang, t)];
  return { html: townCard(lang, town, t) + cards.map((c) => c.html).join(""), sites: linkedOf(cards) };
}
