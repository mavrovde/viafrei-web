/** What a station's cards write alike: the frame of a live card and of a static one, a card's sentences, its freshness sign and the credits at its foot. */
import { unsaidOf } from "../../lib/sources-line.js";
import { esc } from "@viafrei/design";
import { type BlockRead, contextOf, staleSourcesHtml } from "../../blocks/common.js";
import { freshHtml } from "../../blocks/motorway-card.js";
import { creditsOf } from "../../shared/credit-lines.js";
import { arr } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { stationPath } from "../../site/stations.js";

export type Row = Readonly<Record<string, unknown>>;

/** The head's freshness sign of a card whose body says itself when its answer is a kept one past its life (`staleHtml`). */
export const headSign = (lang: Lang, r: BlockRead, now: Date): string => (r.stale ? "" : freshHtml(lang, r, now));

type StationCardId = "board" | "lifts" | "platforms" | "alerts" | "nearby" | "around";

/**
 * A live card (today's `liveCard`: an article `pcard-station-<id>`). `fresh`: the freshness sign of the read it shows
 * (owner 2026-10-27: every block of the page says how fresh its data is), in its head after the title.
 */
export function card(lang: Lang, id: StationCardId, title: string, body: string, foot = "", attention = false, fresh = ""): string {
  const f = foot === "" ? "" : `<footer class="pcard__foot" id="pcard-station-${id}-sources">${foot}</footer>`;
  return `<article class="pcard stpage__card stlive__card pcard--${attention ? "attention" : "ok"}" id="pcard-station-${id}" aria-labelledby="pcard-station-${id}-t"><header class="pcard__head"><h2 class="pcard__title" id="pcard-station-${id}-t">${esc(title)}</h2>${fresh}</header>${body}${f}</article>`;
}
export const leadP = (text: string): string => `<p class="stpage__lead">${esc(text)}</p>`;
export const noteP = (text: string): string => `<p class="stpage__note">${esc(text)}</p>`;

/** The cards of the static part, today's order, each with its anchor (`station-<id>`, the page's jump list). */
type StaticCardId = "facilities" | "around" | "connections" | "sources";
/** A static card (today's `card`: a section `station-<id>`, its heading `station-<id>-h`). */
export function staticCard(id: StaticCardId, title: string, body: string, foot = ""): string {
  const f = foot === "" ? "" : `<footer class="pcard__foot">${foot}</footer>`;
  return `<section class="pcard stpage__card" id="station-${id}" aria-labelledby="station-${id}-h"><h2 class="pcard__title" id="station-${id}-h">${esc(title)}</h2>${body}${f}</section>`;
}

/** A static card's list. */
export const STATIC_LIST = '<ul class="stpage__list">';

/** The credit lines of the families a card shows a datum of; every family of the answer when it names none. */
export function footOf(lang: Lang, r: BlockRead, families: readonly unknown[] = []): string {
  const shown = new Set(families.filter((x): x is string => typeof x === "string"));
  const list = r.meta.attribution.filter((a) => shown.size === 0 || shown.has(a.family));
  const lines = creditsOf(contextOf(lang, r), list);
  return staleSourcesHtml(lang, r, list) + (shown.size === 0 ? unsaidOf(list.length, lines) : lines);
}

/** A page section's credit lines: the families it was read from. */
export function sectionFoot(lang: Lang, page: BlockRead, s: Readonly<Record<string, unknown>> | undefined): string {
  const fams = arr(s?.["sources"]);
  return fams.length === 0 ? "" : footOf(lang, page, fams);
}

/** A card on the station's German page, where the publishers' own words stand; null without a page. */
export const germanCard = (slug: string | null, id: StationCardId): string | null => (slug === null ? null : `${stationPath("de", slug)}#pcard-station-${id}`);
