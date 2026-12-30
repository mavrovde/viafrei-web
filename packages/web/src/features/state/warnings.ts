/** The DWD warnings in force in a Land: as read, which of them the page's first block names, and their card. */
import { overviewOf } from "../../lib/sources-line.js";
import { esc } from "@viafrei/design";
import { type BlockRead, lacksSources, oldWarningsOf, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { isQuiet } from "../../blocks/quiet.js";
import { eventHtml } from "../../blocks/weather-words.js";
import { pagedRows } from "../../lib/card-rows.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { landName } from "../../shared/lands.js";
import { card, failedP, foot, noneP } from "./parts.js";
import { STATE_LIMITS, TOP_WARNING_LEVEL } from "./rules.js";

export type Warning = { readonly event: string | null; readonly level: number; readonly cells: number };

/** The warnings of the answer; null when it failed or carries none of the list. */
export function warningsOf(r: BlockRead | null): readonly Warning[] | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["events"])) return null;
  return objs(r.data["events"]).flatMap((e) => {
    const level = num(e["level"]);
    const cells = num(e["cells"]);
    return level === null || cells === null ? [] : [{ event: str(e["event"]), level, cells }];
  });
}

const highestFirst = (warnings: readonly Warning[]): readonly Warning[] => [...warnings].sort((a, b) => b.level - a.level);

/** The warnings the first block names: from the level that asks for care on, the highest first. */
export const topWarnings = (warnings: readonly Warning[]): readonly Warning[] => highestFirst(warnings.filter((x) => x.level >= TOP_WARNING_LEVEL)).slice(0, STATE_LIMITS.topWarnings);

/** The number beside the weather's jump: none while the answer is missing, or lists nothing because its warnings are old. */
export function warningCount(r: BlockRead | null, warnings: readonly Warning[] | null): number | null {
  if (r === null || warnings === null) return null;
  return warnings.length === 0 && (oldWarningsOf(r) !== null || lacksSources(r)) ? null : warnings.length;
}

function warningHtml(lang: Lang, x: Warning): string {
  const name = eventHtml(lang, x.event);
  const event = name === "" ? "" : `${name} · `;
  return `<li class="statepage__warn statepage__warn--${String(Math.min(4, x.level))}">${event}${esc(fill(BLOCKS_COPY[lang].state.weatherRow, { level: x.level, n: x.cells }))}</li>`;
}

/** The warnings in force, highest level first; none, stale and failed each said as itself. */
export function weatherCard(lang: Lang, code: string, r: BlockRead | null, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const rows = warningsOf(r);
  if (r === null || rows === null) return card("weather", t.weather, failedP(t.weatherFailed));
  const old = oldWarningsOf(r) === null ? "" : failedP(t.weatherStale);
  // a kept copy past its life lists nothing; warnings the API itself calls old stand under the sentence that says so
  if (r.stale) return card("weather", t.weather, old + staleHtml(lang, r, now));
  const none = old === "" ? noneP(isQuiet(lang, { gap: lacksSources(r) }) ? fillHtml(t.weatherNone, { land: nameHtml(landName(lang, code)) }) : esc(BLOCKS_COPY[lang].gap.note)) : "";
  const list = rows.length === 0 ? none : pagedRows(lang, highestFirst(rows).map((x) => warningHtml(lang, x)), '<ul class="statepage__warnings">');
  const credits = foot(lang, r, null);
  return card("weather", t.weather, old + list + (rows.length === 0 ? overviewOf(credits) : credits));
}
