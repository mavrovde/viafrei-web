/** The road's traffic light (`#motorway-ampel`), its reasons and its lamp beside another road's name. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, contextOf, DWD_WARNINGS_FAMILY, instant, oldWarningsReason } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { type Known, saidOr } from "../../blocks/quiet.js";
import { ampelHowLink, ampelSvgHtml } from "../../blocks/motorway-ampel-parts.js";
import { MOTORWAY_STAND_FAMILY } from "../../shared/answer-meta.js";
import { overviewOf } from "../../lib/sources-line.js";
import { creditLines, withoutUnowned } from "../../shared/credit-lines.js";
import { arr, isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isWarningsFamily } from "../../site/summary-credit.js";
import { greenText } from "../situation/lamp.js";
import { familiesOfSituation } from "../situation/sources.js";
import type { AutobahnSight, Conditions, Lamp } from "./conditions.js";

export const LAMP_WORD = { red: "red", amber: "yellow", green: "green" } as const;

/** The card's look for a lamp. */
export const LAMP_CARD = { red: "attention", amber: "info", green: "clear" } as const;

/** The Ampel's reason codes in the main app's words (`why`); a code with none reads as a warning, never dropped. */
const WHY: Readonly<Record<string, string>> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };

/** A reason's word. */
export const whyWord = (lang: Lang, code: string): string => {
  const { why } = BLOCKS_COPY[lang].mw.ampel;
  return why[(WHY[code] ?? "warning") as keyof typeof why];
};

/** Where a reason's rows are on the page. */
const WHY_CARD: Readonly<Record<string, string>> = { road_closed: "#mwk-closures", ramp_closed: "#mwk-closures", jam: "#mwk-jams", narrowing: "#mwk-roadworks", weather_warning: "#mwk-weather" };

/** An answer's lamp and what it is lit by: a motorway's, a Land's. */
type LampOf = Pick<Conditions, "lamp" | "lampReasons" | "sight" | "sourceStamps">;
/** The lamp's first reason in words, for a first line that counts no report ("Wetterwarnung · 2 gemeldet"); null under a green lamp. */
export function reasonOfLamp(lang: Lang, d: LampOf, now: Date): string | null {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const x = d.lampReasons.find((r) => r.count > 0);
  if (d.lamp === "green" || x === undefined) return null;
  if (x.reason === "limited_sight") return weatherSightOf(lang, d, now) ?? c.sight.word;
  return `${whyWord(lang, x.reason)} · ${fill(c.grouped, { n: x.count })}`;
}

export function lampHtml(lang: Lang, lamp: Lamp | null): string {
  const c = BLOCKS_COPY[lang].mw;
  if (lamp === null) return `<span class="mw-lamp mw-lamp--grey"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.crossings.lamp, { lamp: c.crossings.grey }))}</span>`;
  const w = LAMP_WORD[lamp];
  return `<span class="mw-lamp mw-lamp--${w}"><span class="mw-lamp__dot" aria-hidden="true"></span>${esc(fill(c.crossings.lamp, { lamp: c.ampel.lamp[w] }))}</span>`;
}

/** The reason the Autobahn GmbH's limited sight gives: its reading is old (with its Stand) or missing; null when read. */
function sightTextOf(lang: Lang, sight: AutobahnSight | null, now: Date): string | null {
  if (sight === null) return null;
  const c = BLOCKS_COPY[lang].mw.ampel.sight;
  return sight.state === "stale" ? fill(c.autobahnStale, { t: berlinWhen(lang, sight.at, now) }) : c.autobahnMissing;
}

/** The DWD warnings' part of the road's limited sight: old (with the last good check) or missing; null when current or not said. */
function weatherSightOf(lang: Lang, d: LampOf, now: Date): string | null {
  const w = arr(d.sight).find((x) => isObj(x) && x["group"] === "weather" && x["state"] !== "fresh");
  if (!isObj(w)) return null;
  const c = BLOCKS_COPY[lang].mw;
  if (w["state"] !== "stale") return `${c.cards.kind.weather}: ${c.ampel.sight.word}`;
  return oldWarningsReason(lang, instant(arr(d.sourceStamps).filter(isObj).find((s) => s["family"] === DWD_WARNINGS_FAMILY)?.["lastCheckedAt"]), now);
}

/** One reason of the lamp, as its line and its row say it. */
type Reason = {
  readonly lamp: Lamp;
  readonly word: string;
  /** How many reports it groups; null for a source out of sight, which counts no report. */
  readonly count: number | null;
  /** Where its rows are on the page. */
  readonly href: string | null;
  /** Said as a sentence of its own, not as a kind of report. */
  readonly plain?: boolean;
};
/**
 * The lamp's reasons as the API groups them, in its order. The DWD warnings' sight has a sentence of its own and stands
 * for the group it names; the plain word stands for the other sources, if any. The Autobahn GmbH's stands after the red
 * reasons and before the yellow ones (today's order by lamp).
 */
export function lampReasonsOf(lang: Lang, d: Conditions, sight: AutobahnSight | null, now: Date): readonly Reason[] {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const weather = weatherSightOf(lang, d, now);
  const onlyWeather = weather !== null && arr(d.sight).every((x) => !isObj(x) || x["state"] === "fresh" || x["group"] === "weather");
  const reasons = d.lampReasons
    .filter((x) => x.count > 0)
    .flatMap(({ lamp, reason, count }): Reason[] => {
      if (reason !== "limited_sight") return [{ lamp, word: whyWord(lang, reason), count, href: WHY_CARD[reason] ?? null }];
      return [...(weather === null ? [] : [{ lamp, word: weather, count: null, href: "#mwk-weather", plain: true }]), ...(onlyWeather ? [] : [{ lamp, word: c.sight.word, count: null, href: null }])];
    });
  const own = sightTextOf(lang, sight, now);
  if (own === null) return reasons;
  const red = reasons.filter((x) => x.lamp === "red").length;
  return [...reasons.slice(0, red), { lamp: "amber", word: own, count: null, href: null, plain: true }, ...reasons.slice(red)];
}

const wordHtml = (x: Reason): string => (x.plain === true ? esc(x.word) : `<strong>${esc(x.word)}</strong>`);
function reasonHtml(lang: Lang, x: Reason): string {
  const said = wordHtml(x) + (x.count === null ? "" : ` · ${esc(fill(BLOCKS_COPY[lang].mw.ampel.grouped, { n: x.count }))}`);
  return `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]}">${x.href === null ? said : `<a href="${x.href}">${said}</a>`}</li>`;
}

/** The Ampel: the road's lamp, its reasons, the scope line; `how`: with the link to the rule it is lit by, which an exit page leaves to its road's page. `known`: what the page knows beside the lamp, before a lamp without a reason says that nothing is reported. */
export function ampelHtml(lang: Lang, road: string, d: Conditions, r: BlockRead, now: Date, scope: "road" | "choice" = "road", sight: AutobahnSight | null = null, how = true, known: Known = { gap: false }): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  // today's limited sight of the Autobahn GmbH keeps the lamp from green and is said as a reason of its own
  const lamp: Lamp = sight !== null && d.lamp === "green" ? "amber" : d.lamp;
  const w = LAMP_WORD[lamp];
  const reasons = lampReasonsOf(lang, d, sight, now);
  const first = reasons[0];
  const said = first === undefined ? esc(saidOr(lang, known, fill(greenText(lang, d.situations, now), { t: berlinWhen(lang, atOf(r), now) }))) : wordHtml(first);
  const why = first === undefined ? "" : `<ol class="ampel__why" id="ampel-why" aria-label="${esc(c.reasonsLabel)}">${reasons.map((x) => reasonHtml(lang, x)).join("")}</ol>`;
  // a reason that counts the DWD's warnings is our summary of them: its line stands with it
  const warned = d.lampReasons.some((x) => x.reason === "weather_warning" && x.count > 0) ? r.meta.attribution.filter((a) => isWarningsFamily(a.family)) : [];
  // the lamp is made of the road's reports, none of them shown here; a note no source carries stands with the page's sources
  const told = new Set([MOTORWAY_STAND_FAMILY, ...d.situations.flatMap(familiesOfSituation)]);
  const judged = r.meta.attribution.filter((x) => told.has(x.family) && !warned.includes(x));
  const own = { ...contextOf(lang, r), meta: withoutUnowned(r.meta) };
  const text =
    `<p class="ampel__line" id="ampel-line"><strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${said}</p>` +
    `<p class="motorway__note ampel__scope">${esc(fill(c.scope[scope], { road }))}</p>${why}${overviewOf(creditLines(own, judged).join(""))}${creditLines(own, warned).join("")}`;
  return (
    `<section class="pcard pcard--${LAMP_CARD[lamp]} ampel ampel--${w}" id="motorway-ampel" aria-labelledby="ampel-h"><header class="pcard__head"><h2 class="pcard__title ampel__title" id="ampel-h">${esc(fill(c.head, { road }))}</h2></header>` +
    `<div class="ampel__body">${ampelSvgHtml(lang, w, "ampel", first === undefined ? "ampel-line" : "ampel-why")}<div class="ampel__text">${text}</div></div>${how ? ampelHowLink(lang) : ""}</section>`
  );
}

/**
 * #1085 AC 2 (prod 0.11.7): each reason of the Ampel links the first row of its kind the page renders (`#mw-c0`), so the
 * reason leads to the report itself and the filter (D8) can tell whether it hid that row; a kind whose card holds no row
 * keeps the link to its card.
 */
export function linkAmpelRows(html: string): string {
  const why = /<ol class="ampel__why" id="ampel-why"[\s\S]*?<\/ol>/u.exec(html)?.[0];
  if (why === undefined) return html;
  const linked = why.replace(/href="#(mwk-[a-z]+)"/gu, (m, card: string) => {
    const at = html.indexOf(` id="${card}"`);
    if (at < 0) return m;
    // the next card's own id (` id="mwk-jams"`), never one of this card's inner ids (` id="mwk-closures-t"`)
    const after = / id="mwk-[a-z]+"/gu;
    after.lastIndex = at + card.length + 6;
    const next = after.exec(html)?.index ?? -1;
    const row = /<li id="(mw-[a-z]+\d+)"/u.exec(html.slice(at, next < 0 ? undefined : next))?.[1];
    return row === undefined ? m : `href="#${row}"`;
  });
  return html.replace(why, () => linked);
}
