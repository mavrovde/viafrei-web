/** The road's traffic light (`#motorway-ampel`), its reasons and its lamp beside another road's name. */
import { esc } from "@viafrei/design";
import { atOf, berlinWhen, type BlockRead, contextOf, DWD_WARNINGS_FAMILY, instant, oldWarningsReason } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { greenText } from "../../blocks/entry.js";
import { ampelHowHtml, ampelSvgHtml } from "../../blocks/motorway-ampel-parts.js";
import { creditLines } from "../../shared/credit-lines.js";
import { arr, isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isWarningsFamily } from "../../site/summary-credit.js";
import type { AutobahnSight, Conditions, Lamp } from "./conditions.js";

const LAMP_WORD = { red: "red", amber: "yellow", green: "green" } as const;

const LAMP_CARD = { red: "attention", amber: "info", green: "clear" } as const;

/** The Ampel's reason codes in the main app's words (`why`); a code with none reads as a warning, never dropped. */
const WHY: Readonly<Record<string, string>> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };

/** Where a reason's rows are on the page. */
const WHY_CARD: Readonly<Record<string, string>> = { road_closed: "#mwk-closures", ramp_closed: "#mwk-closures", jam: "#mwk-jams", narrowing: "#mwk-roadworks", weather_warning: "#mwk-weather" };

/** The lamp's first reason in words, for a first line that counts no report ("Wetterwarnung · 2 gemeldet"); null under a green lamp. */
export function reasonOfLamp(lang: Lang, d: Conditions, now: Date): string | null {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const x = d.lampReasons.find((r) => r.count > 0);
  if (d.lamp === "green" || x === undefined) return null;
  if (x.reason === "limited_sight") return weatherSightOf(lang, d, now) ?? c.sight.word;
  return `${c.why[(WHY[x.reason] ?? "warning") as keyof typeof c.why]} · ${fill(c.grouped, { n: x.count })}`;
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
function weatherSightOf(lang: Lang, d: Conditions, now: Date): string | null {
  const w = arr(d.sight).find((x) => isObj(x) && x["group"] === "weather" && x["state"] !== "fresh");
  if (!isObj(w)) return null;
  const c = BLOCKS_COPY[lang].mw;
  if (w["state"] !== "stale") return `${c.cards.kind.weather}: ${c.ampel.sight.word}`;
  return oldWarningsReason(lang, instant(arr(d.sourceStamps).filter(isObj).find((s) => s["family"] === DWD_WARNINGS_FAMILY)?.["lastCheckedAt"]), now);
}

/** The Ampel: the road's lamp, its reasons grouped by code (the API counts them), the scope line. */
export function ampelHtml(lang: Lang, road: string, d: Conditions, r: BlockRead, now: Date, scope: "road" | "choice" = "road", sight: AutobahnSight | null = null): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  // today's limited sight of the Autobahn GmbH keeps the lamp from green and is said as a reason of its own
  const lamp: Lamp = sight !== null && d.lamp === "green" ? "amber" : d.lamp;
  const w = LAMP_WORD[lamp];
  const sightText = sightTextOf(lang, sight, now);
  type Row = { readonly lamp: Lamp; readonly html: string; readonly head: string };
  const weatherSight = weatherSightOf(lang, d, now);
  // the weather's own sight reason stands for the group it names; the plain word for the other sources, if any
  const onlyWeather = weatherSight !== null && arr(d.sight).every((x) => !isObj(x) || x["state"] === "fresh" || x["group"] === "weather");
  const rows: Row[] = d.lampReasons
    .filter((x) => x.count > 0)
    .flatMap((x): Row[] => {
      if (x.reason === "limited_sight") {
        // a source out of sight is no warning, and its count is of sources, not of reports
        const word = `<strong>${esc(c.sight.word)}</strong>`;
        const weather: Row[] = weatherSight === null ? [] : [{ lamp: x.lamp, head: esc(weatherSight), html: `<a href="#mwk-weather">${esc(weatherSight)}</a>` }];
        return onlyWeather ? weather : [...weather, { lamp: x.lamp, head: word, html: word }];
      }
      const what = `<strong>${esc(c.why[(WHY[x.reason] ?? "warning") as keyof typeof c.why])}</strong>`;
      const word = `${what} · ${esc(fill(c.grouped, { n: x.count }))}`;
      const to = WHY_CARD[x.reason];
      return [{ lamp: x.lamp, head: what, html: to === undefined ? word : `<a href="${to}">${word}</a>` }];
    });
  // the sight reason stands after the red reasons and before the yellow ones (today's order by lamp)
  if (sightText !== null) rows.splice(rows.filter((x) => x.lamp === "red").length, 0, { lamp: "amber", head: esc(sightText), html: esc(sightText) });
  const line =
    rows.length === 0
      ? `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${esc(fill(greenText(lang, d.situations, now), { t: berlinWhen(lang, atOf(r), now) }))}`
      : `<strong class="ampel__word">${esc(c.lamp[w])}</strong> — ${rows[0]?.head ?? ""}`;
  const reason = (x: Row): string => `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]}">${x.html}</li>`;
  const why = rows.length === 0 ? "" : `<ol class="ampel__why" id="ampel-why" aria-label="${esc(c.reasonsLabel)}">${rows.map(reason).join("")}</ol>`;
  // a reason that counts the DWD's warnings is our summary of them: its line stands with it
  const warned = d.lampReasons.some((x) => x.reason === "weather_warning" && x.count > 0) ? r.meta.attribution.filter((a) => isWarningsFamily(a.family)) : [];
  const source = creditLines(contextOf(lang, r), warned).join("");
  return `<section class="pcard pcard--${LAMP_CARD[lamp]} ampel ampel--${w}" id="motorway-ampel" aria-labelledby="ampel-h"><header class="pcard__head"><h2 class="pcard__title ampel__title" id="ampel-h">${esc(fill(c.head, { road }))}</h2></header><div class="ampel__body">${ampelSvgHtml(lang, w, "ampel", why === "" ? "ampel-line" : "ampel-why")}<div class="ampel__text"><p class="ampel__line" id="ampel-line">${line}</p><p class="motorway__note ampel__scope">${esc(fill(c.scope[scope], { road }))}</p>${why}${source}</div></div>${ampelHowHtml(lang)}</section>`;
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
