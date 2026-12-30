/** One charging site's block, the same on its page and on the cards of a place, a station and a motorway. */
import { esc } from "@viafrei/design";
import { pricesLine } from "../../blocks/charging-prices.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { mapLink } from "../../blocks/map-app.js";
import { publicationText, TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { factsOf, type PlaceFacts } from "../facts/facts.js";
import { factsHtml, nowHtml, ruleHtml } from "../facts/html.js";
import { addressOf } from "./address.js";
import { plugHtml } from "./plugs.js";
import { POWER_CLASS_NAME, powerClassOf } from "./power.js";
import { maxPowerOf, plugsOf, REGISTER_FAMILY, ruleOfSite, type Site, tallyOf } from "./site.js";
import { chargerBayHtml, chargingAvailabilityHtml, dotsHtml, endedSourceLine } from "./status.js";

/** The site's map link (an OpenStreetMap point), or "". */
export const mapLinkOf = (lang: Lang, s: Pick<Site, "lat" | "lon">): string => mapLink(lang, s.lat, s.lon);

/** A row's map link after its distance on a card: " · <link>", or "" (the main app's `mapPart`). */
export const chargingMapPart = (lang: Lang, s: Site): string => {
  const m = mapLinkOf(lang, s);
  return m === "" ? "" : ` · ${m}`;
};

/**
 * The main app's `chargingBlockHtml` (#1118), one site's block, as the cards of a place, a station and a motorway show it:
 *  1. the operator as a text badge, the site's own name where it is not the operator's, the address, then `where`
 *     (the card's distance and map link); the badge and name link the site's page (`page`);
 *  2. the highest power with its class chip, the points, a chip per plug the source publishes;
 *     then what it costs, when published (`pricesLine`): all prices of one point; the site's own page says every different
 *     one itself;
 *  3. the live state: the dots and the availability words where a feed states any point's (a register row states
 *     none, and says nothing here), or an ended source's line in their place;
 *  4. only when present: the bay beside the charger and the register marker with the register's own date;
 *  5. only when the source states it: when the site's data was published, on a line of its own, apart from the live
 *     status and its time (`Site.published`). It names no publisher (a collected feed's is not the operator): the
 *     credit line does. A register row's date stands with its marker;
 *  6. the facts of the place (`features/facts`): open now, the greatest height, the means of payment, the rest behind one tap.
 */
export function chargingBlockHtml(lang: Lang, s: Site, now: Date, where: string, page: string | null = null): string {
  return `${chargingHead(s, where, page)}${chargingPowerLine(lang, s)}${pricesLine(lang, s.points, false, now)}${chargingStateHtml(lang, s, now)}`;
}

/** What the site's operator states of the place; its name, operator and address stand in the block's first line. Where its hours are not stated, its register's word that it is open at all hours is. */
export function siteFacts(s: Site, now: Date): PlaceFacts {
  const facts = factsOf(s.row, now, "charging");
  const always: Partial<PlaceFacts> = s.wholeDay && facts.hours === null ? { now: { open: true, next: null }, hours: { always: true, times: [], holidays: "stated", exceptions: [], text: null } } : {};
  return { ...facts, ...always, rule: ruleOfSite(s.row), operator: undefined, address: undefined };
}
/** Whether a site's own page says in its lead that it is open at all hours: never against its stated hours. */
export const leadSaysAlways = (s: Site, f: PlaceFacts): boolean => s.wholeDay && (f.hours === undefined || f.hours?.always === true) && f.now?.open !== false;

/** What a feed and the site's own data say of it, points 3 to 6: all a site's own page (`own`) takes from here, its lead says the rest. */
export function chargingStateHtml(lang: Lang, s: Site, now: Date, own = false): string {
  const extra = [...(s.bay === null ? [] : [chargerBayHtml(lang, s.bay, now)]), ...(s.family === REGISTER_FAMILY ? [registerHtml(lang, s)] : [])];
  const extraLine = extra.length === 0 ? "" : `<div class="evst__extra">${extra.join(" · ")}</div>`;
  const stated = siteFacts(s, now);
  const facts = own && leadSaysAlways(s, stated) ? { ...stated, now: null } : stated;
  return `${chargingLive(lang, s, now)}${extraLine}${siteDataLine(lang, s)}${ruleHtml(lang, facts.rule)}${nowHtml(lang, facts, now)}${factsHtml(lang, facts, now)}`;
}

/** The register marker, with the day of the register the row was read from, when stated. */
function registerHtml(lang: Lang, s: Site): string {
  const day = s.published === null ? null : publicationText(s.published, lang);
  return esc(BLOCKS_COPY[lang].place.charging.register) + (day === null ? "" : ` (${esc(day)})`);
}

/** When the site's data was published; "" when the source states none or none that can be read. */
function siteDataLine(lang: Lang, s: Site): string {
  const t = s.published === null || s.family === REGISTER_FAMILY ? null : publicationText(s.published, lang);
  return t === null ? "" : `<div class="evst__data">${esc(fill(BLOCKS_COPY[lang].place.charging.siteData, { t }))}</div>`;
}

/** A charging block's first line: the operator's badge, the site's own name, the address and `where`. */
function chargingHead(s: Site, where: string, page: string | null): string {
  const badge = s.operator === null ? "" : `<span class="evst__op" translate="no">${esc(s.operator)}</span> `;
  const own = s.name !== null && s.name.toLowerCase() !== (s.operator ?? "").toLowerCase() ? s.name : null;
  const address = addressOf(s.street, s.number, s.city);
  const label = own ?? (s.operator === null ? address : null);
  const name = label === null ? "" : `<strong>${nameHtml(label)}</strong> `;
  const addr = address !== null && address !== label ? `<span class="pcard__addr">${nameHtml(address)}</span> ` : "";
  const badgeName = badge + name;
  const who = page === null || badgeName === "" ? badgeName : `<a class="evst__page" href="${esc(page)}">${badgeName.trimEnd()}</a> `;
  return `<div class="evst__head">${who}${addr}<span class="evst__where">${where}</span></div>`;
}

/** A charging block's power line: the highest power with its class chip, the points, a chip per plug; "" with none. */
function chargingPowerLine(lang: Lang, s: Site): string {
  const k = BLOCKS_COPY[lang].place.charging;
  const maxKw = maxPowerOf(s);
  const plugs = plugsOf(s);
  const cls = powerClassOf(maxKw, plugs);
  const power: string[] = [];
  if (maxKw !== null && cls !== null) {
    const kw = `<span class="evst__kw num">${esc(numberFormat(TAGS[lang], { maximumFractionDigits: 0 }).format(maxKw))}</span>`;
    const upTo = esc(fill(k.upTo, { kw: "\u0000" })).replace("\u0000", () => kw);
    power.push(`<span class="evst__max">${upTo}</span>`, `<span class="evst__class" translate="no">${POWER_CLASS_NAME[cls]}</span>`);
  }
  if (s.points.length > 0) power.push(`<span class="evst__pts">${esc(plural(lang, k.points, s.points.length))}</span>`);
  for (const p of plugs) power.push(`<span class="evst__plug">${plugHtml(lang, p)}</span>`);
  return power.length === 0 ? "" : `<div class="evst__power">${power.join(" ")}</div>`;
}

/** A charging block's live line: an ended source's line, or the dots and words where a feed states a point's state. */
function chargingLive(lang: Lang, s: Site, now: Date): string {
  if (s.ended !== null) return `<div class="evst__live">${esc(endedSourceLine(lang, s.ended.lastBodyAt))}</div>`;
  if (!s.points.some((p) => p.published)) return "";
  return `<div class="evst__live">${dotsHtml(tallyOf(s.points))}${chargingAvailabilityHtml(lang, s.points, now)}</div>`;
}
