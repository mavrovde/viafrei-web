/** The Land's stations most affected now: cancelled and late departures of the next hour, alerts, lifts out. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { gapIn, isQuiet } from "../../blocks/quiet.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { anyText, arr, objs, str } from "../../shared/json.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { isStationSlug, stationPath } from "../../site/stations.js";
import { stationChips, stationTopRows } from "../station/top.js";
import { landName } from "../../shared/lands.js";
import { failedP, foot, noneP, subhead } from "./parts.js";
import { STATE_LIMITS } from "./rules.js";

type StationRow = ReturnType<typeof stationTopRows>[number];

/**
 * The rows shown, the most affected first (the read's `state` ranks them; each row's district is checked again), and
 * the families they are read from (viafrei-web#100): null, every family of the answer, when a row names none or none
 * is shown, for "none" is read from every family's figures. Null for a read that failed.
 */
export function affectedStations(r: BlockRead | null, code: string): { readonly rows: readonly StationRow[]; readonly families: ReadonlySet<string> | null } | null {
  if (r === null || !Array.isArray(r.data)) return null;
  const shown = objs(r.data)
    .filter((x) => (str(x["districtCode"]) ?? "").startsWith(code))
    .flatMap((x) => stationTopRows([x]).map((row) => ({ row, families: Array.isArray(x["families"]) ? arr(x["families"]).flatMap((f) => anyText(f) ?? []) : null })))
    .filter((x) => x.row.cancelled + x.row.late > 0)
    .slice(0, STATE_LIMITS.stations);
  const families = shown.flatMap((x) => x.families ?? []);
  return { rows: shown.map((x) => x.row), families: shown.length === 0 || shown.some((x) => x.families === null) ? null : new Set(families) };
}

function stationHtml(lang: Lang, x: StationRow): string {
  const name = `<span class="sttop__n" translate="no">${esc(x.name)}</span><span class="sttop__c">${stationChips(lang, x)}</span>`;
  return x.slug !== null && isStationSlug(x.slug) ? `<li><a class="sttop" href="${esc(stationPath(lang, x.slug))}">${name}</a></li>` : `<li><span class="sttop">${name}</span></li>`;
}

/** Five stations, each a link to its page with the home block's chips. A read that failed says so; none says none. */
export function stationsBlock(lang: Lang, code: string, r: BlockRead | null): string {
  const t = BLOCKS_COPY[lang].state;
  const land = nameHtml(landName(lang, code));
  const head = subhead(t.stationsHead);
  // GSC 2026-12-21: the station pages were reached through the sitemap alone ("URL is unknown"); the Land's whole
  // station list (`/station?land=<key>`, noindex, follow) is linked from its Land page whatever the read answered
  const all = `<p><a href="${esc(`${pathFor("stations", lang)}?land=${code}`)}">${fillHtml(t.stationsAll, { land })}</a></p>`;
  const affected = affectedStations(r, code);
  if (r === null || affected === null) return head + failedP(t.sectionFailed) + all;
  const list = affected.rows.length === 0 ? noneP(isQuiet(lang, { gap: gapIn(r) }) ? fillHtml(t.stationsNone, { land }) : esc(BLOCKS_COPY[lang].gap.note)) : `<ol class="statepage__stations">${affected.rows.map((x) => stationHtml(lang, x)).join("")}</ol>`;
  return head + list + all + foot(lang, r, affected.families);
}
