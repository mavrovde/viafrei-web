/** What several cards of a place write alike: the lamp, the map links and the age of a row or a card, the credits at its foot. */
import { type BlockRead, contextOf, creditedFamilies, staleSourcesHtml, statedFamilies } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { freshHtml, type warningsFreshHtml } from "../../blocks/motorway-card.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { oneOfThem, overviewOf } from "../../lib/sources-line.js";
import type { PlaceLorry } from "../../blocks/place-lorry.js";
import { creditsOf } from "../../shared/credit-lines.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { arr, isObj, num } from "../../shared/json.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { type EnergyKind, townEnergyPath } from "../../site/energy.js";
import type { Lang } from "../../site/pages.js";
import { TOWN_ENERGY_WORDS } from "../town-energy/words.js";
import type { CardContext } from "./card.js";
import { PR_FAMILIES } from "./rules.js";
import { esc } from "@viafrei/design";

export type Row = Readonly<Record<string, unknown>>;

/** A row's map links (" · Karte" and the map-app slot) from its `location`; nothing when the answer gives the row no point. */
export const locationMap = (lang: Lang, v: unknown): string => (isObj(v) ? mapPart(lang, num(v["lat"]), num(v["lon"])) : "");

export type Lamp = "red" | "amber" | "green";

export const isLamp = (v: unknown): v is Lamp => v === "red" || v === "amber" || v === "green";

export const LAMP_WORD = { red: "red", amber: "yellow", green: "green" } as const;

/** "Ampel dort: Gelb", the motorway pages' mark; grey when the lamp was not read. */
export function lampHtml(lang: Lang, lamp: Lamp | null): string {
  const c = BLOCKS_COPY[lang].mw;
  const w = lamp === null ? "grey" : LAMP_WORD[lamp];
  return `<span class="mw-lamp mw-lamp--${w}"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.crossings.lamp, { lamp: lamp === null ? c.crossings.grey : c.ampel.lamp[LAMP_WORD[lamp]] }))}</span>`;
}

/** The link from a town's fuel or charging card to its page on that alone; "" where it has none, and on a point's cards. */
export const energyPageLink = (kind: EnergyKind, c: Pick<CardContext, "lang" | "label" | "slug" | "energy">): string =>
  c.slug === null || c.energy?.includes(kind) !== true
    ? ""
    : `<p class="pcard__note"><a href="${esc(townEnergyPath(kind, c.lang, c.slug))}">${fillHtml(TOWN_ENERGY_WORDS[c.lang][kind].name, { town: nameHtml(c.label) })}</a></p>`;

export const ring = (lang: Lang, m: number): string => distanceText(lang, m);

/** The families no place card shows a datum of: fuel prices are the person-gated fragment's alone (`place-fuel.ts`). */
const NEVER_CREDITED = new Set(["tankerkoenig"]);

/**
 * The answer's credit lines beside a card's rows: every source the rows shown state (`creditedFamilies`), or, for a card that
 * shows none, every family the answer names. One answer can feed several cards (`listNearby`: stations, junctions,
 * needs), so a card credits its own rows' sources, never another card's.
 */
export function footOf(lang: Lang, r: BlockRead, rows: readonly unknown[] = [], emptyCreditsAll = true, lorry: PlaceLorry | null = null, asked: readonly string[] = []): string {
  return footLines(lang, r, rows, emptyCreditsAll, lorry, asked);
}

/** The credit lines of a card's foot (`footOf`): the families of the rows shown, or every family of an answer with none. `asked`: families credited though no row of theirs is shown. */
export function footLines(lang: Lang, r: BlockRead, rows: readonly unknown[] = [], emptyCreditsAll = true, lorry: PlaceLorry | null = null, asked: readonly string[] = []): string {
  const shown = new Set([...statedFamilies(rows), ...(lorry?.foot ?? [])]);
  const credited = creditedFamilies(r, rows);
  const families = new Set([...shown, ...credited, ...(lorry?.asked ?? []), ...asked]);
  // P+R NRW is credited in its own block (`rideHtml`), never in the card foot; so are the city's coach places and bays;
  // and a lorry block's ODbL lines, which stand inside their block (#1193: each register line once per card)
  const aside = new Set(arr(r.meta.around?.["roadContext"]).map((x) => (isObj(x) ? x["sourceFamily"] : null)));
  const inBlock = lorry?.inBlock ?? new Set<string>();
  const list = r.meta.attribution.filter((a) => !NEVER_CREDITED.has(a.family) && !PR_FAMILIES.has(a.family) && !inBlock.has(a.family) && ((emptyCreditsAll && families.size === 0 && !aside.has(a.family)) || families.has(a.family)));
  const of = (some: readonly Attribution[]): string => (some.length === 0 ? "" : staleSourcesHtml(lang, r, some) + creditsOf(contextOf(lang, r), some));
  // no row to say whose sources answered: every one asked for the area, none of whose figures is shown. `listRoadConditions`
  // names all of them, also those that cover other places (the API states no reach of a source yet)
  const guessed = list.filter((a) => credited.has(a.family) && !shown.has(a.family));
  return of(list.filter((a) => shown.has(a.family))) + oneOfThem(of(guessed)) + overviewOf(of(list.filter((a) => !shown.has(a.family) && !guessed.includes(a))));
}

/** The age of a card's read; none for one that failed, nor for a kept answer past its life, which the card's body says (`staleHtml`). */
export const ageOf = (r: BlockRead | null | undefined, c: CardContext, sign: typeof warningsFreshHtml = freshHtml): string => (r === null || r === undefined || r.stale ? "" : sign(c.lang, r, c.now));
