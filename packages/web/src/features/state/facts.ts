/** The facts of a Land: its largest towns, its area, its capital and its neighbours; and what this page leaves to others. */
import { esc, PAGE_HEAD_COPY, raw, statusLamp, type StatusLamp } from "@viafrei/design";
import { type Asked, askedHtml } from "../../blocks/asked.js";
import { type BlockRead, lampOn } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { pagedRows } from "../../lib/card-rows.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import type { PlaceIndexEntry } from "../../lib/place-catalogue.js";
import { nameHtml } from "../../shared/html.js";
import { anyText, arr, isObj, num, objs, str } from "../../shared/json.js";
import { PLACE_SITEMAP_MIN_POPULATION } from "../../site/place-threshold.js";
import type { Lang } from "../../site/pages.js";
import { isPlaceSlug, placePath } from "../../site/places.js";
import { countsOf, countsText, type KindCounts, lampOf } from "./counts.js";
import { isCityState, landName, landPath } from "../../shared/lands.js";
import { card, failedP, foot, link, methodP } from "./parts.js";
import { FACT_REGISTERS, SWEEP, TOWN_REGISTER } from "./rules.js";

/** A town of the Land; `lamp` null when the answer states none for it. */
export type Town = { readonly name: string; readonly slug: string | null; readonly lamp: StatusLamp | null; readonly counts: KindCounts | null };

export function townsOf(v: unknown): readonly Town[] {
  return objs(v).flatMap((c) => {
    const name = str(c["name"]);
    return name === null ? [] : [{ name, slug: str(c["slug"]), lamp: c["lamp"] === null || c["lamp"] === undefined ? null : lampOf(c["lamp"]), counts: countsOf(c["counts"]) }];
  });
}
export const townLink = (lang: Lang, c: Town): string => (c.slug !== null && isPlaceSlug(c.slug) ? link(placePath(lang, c.slug), c.name) : nameHtml(c.name));

function townHtml(lang: Lang, c: Town): string {
  if (c.lamp === null) return `<li>${townLink(lang, c)}</li>`;
  const counts = c.counts === null ? "" : countsText(lang, c.counts);
  return `<li class="statepage__city statepage__city--${c.lamp}">${String(statusLamp(raw(esc(PAGE_HEAD_COPY[lang].lamp[c.lamp]))))}${townLink(lang, c)}${counts === "" ? "" : ` · ${esc(counts)}`}</li>`;
}

/** The largest towns, each with its lamp and counts; no card when the answer holds none. */
export const citiesCard = (lang: Lang, r: Asked): string =>
  askedHtml(r, card("cities", BLOCKS_COPY[lang].state.cities, failedP(BLOCKS_COPY[lang].state.sectionFailed)), (a) => citiesHtml(lang, a));

function citiesHtml(lang: Lang, r: BlockRead): string {
  if (!isObj(r.data)) return "";
  // an old answer lights no lamp (`lampOn`)
  const towns = townsOf(r.data["cities"]).map((x) => (x.lamp === null ? x : { ...x, lamp: lampOn(r, x.lamp) ?? "unknown" }));
  if (towns.length === 0) return "";
  const t = BLOCKS_COPY[lang].state;
  const lamped = towns.some((c) => c.lamp !== null);
  const rows = pagedRows(lang, towns.map((c) => townHtml(lang, c)), '<ul class="statepage__cities">');
  return card("cities", t.cities, rows + (lamped ? methodP(t.citiesNote) : "") + foot(lang, r, new Set(lamped ? [TOWN_REGISTER, SWEEP] : [TOWN_REGISTER])));
}

/** The places of the Land the sitemaps list, by name, linked: a click from here to each. The heading says from which size on. The card says so where the list, or the answer that credits its register, did not come. */
export function placesCard(lang: Lang, code: string, places: Asked<readonly PlaceIndexEntry[]>, facts: BlockRead | null): string {
  const title = `${fill(BLOCKS_COPY[lang].state.placesFrom, { n: numberFormat(TAGS[lang]).format(PLACE_SITEMAP_MIN_POPULATION) })}: ${landName(lang, code)}`;
  const read = places == null || facts === null ? null : { places, facts };
  return askedHtml(places === undefined ? undefined : read, card("places", title, failedP(BLOCKS_COPY[lang].state.sectionFailed)), (r) => placesHtml(lang, title, r.places, r.facts));
}
function placesHtml(lang: Lang, title: string, places: readonly PlaceIndexEntry[], facts: BlockRead): string {
  if (places.length === 0) return "";
  const rows = pagedRows(lang, places.map((p) => `<li>${link(placePath(lang, p.slug), p.name)}</li>`), '<ul class="statepage__cities">');
  return card("places", title, rows + foot(lang, facts, new Set([TOWN_REGISTER])));
}

/** The two registers of the facts; where the answer credits another in their place, every line of it. */
const factFamilies = (r: BlockRead): ReadonlySet<string> | null => (FACT_REGISTERS.every((f) => r.meta.attribution.some((a) => a.family === f)) ? new Set(FACT_REGISTERS) : null);

/** The neighbours of an answer, each as its name linked to its page; a code that is no Land's is left out. */
export const neighbourLinks = (lang: Lang, v: unknown): readonly string[] =>
  arr(v).flatMap((x) => {
    const code = anyText(x) ?? "";
    const page = landPath(lang, code);
    return page === null ? [] : [link(page, landName(lang, code))];
  });

/** The area, the capitals (a city-state's own town) and the neighbours, each a link. */
export function factsCard(lang: Lang, code: string, r: BlockRead | null): string {
  const t = BLOCKS_COPY[lang].state;
  const area = isObj(r?.data) ? num(r.data["areaKm2"]) : null;
  if (r === null || !isObj(r.data) || area === null) return card("facts", t.facts, failedP(t.sectionFailed));
  const nf = numberFormat(TAGS[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const capitals = townsOf(r.data["capitals"]).map((c) => townLink(lang, c)).join(", ");
  const named = (word: string, html: string): string => (html === "" ? "" : `<li>${esc(word)}: ${html}</li>`);
  const rows = `<li>${esc(fill(t.area, { area: nf.format(area) }))}</li>${named(isCityState(code) ? t.cityState : t.capital, capitals)}${named(t.neighbours, neighbourLinks(lang, r.data["neighbours"]).join(", "))}`;
  return card("facts", t.facts, `<ul class="statepage__facts">${rows}</ul>${foot(lang, r, factFamilies(r))}`);
}

/** Charging, parking and lorries: where they stand instead (no figure per Land). */
export function elsewhereCard(lang: Lang): string {
  const t = BLOCKS_COPY[lang].state;
  return card("elsewhere", t.elsewhere, `<ul class="statepage__honestlist">${[t.chargingLine, t.parkingLine, t.lorryLine].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`);
}

/** MF1: no price, no count, no MTS-K line — a plain link to the fuel page. */
export const fuelCard = (lang: Lang): string => `<section class="statepage__card" id="state-fuel"><p><a href="/${lang}/fuel">${esc(BLOCKS_COPY[lang].state.fuel)}</a></p></section>`;
