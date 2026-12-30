/** The public-transport alerts that name a stop in the Land. */
import { esc } from "@viafrei/design";
import { berlinWhen, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn, isQuiet } from "../../blocks/quiet.js";
import { showsOriginal } from "../../i18n/original.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { anyText, arr, isObj, num, objs, str } from "../../shared/json.js";
import { foreignHtml, foreignNotes, type ForeignText, translationOf } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { landName, landPath } from "../../shared/lands.js";
import { failedP, foot, noneP, subhead } from "./parts.js";
import { ALERT_LINES, STATE_LIMITS } from "./rules.js";

type Alert = { readonly headline: ForeignText; readonly lines: readonly string[]; readonly until: Date | null; readonly families: readonly string[] };

const textsOf = (v: unknown): readonly string[] => arr(v).flatMap((x) => anyText(x) ?? []);

/** The alerts shown and how many more there are; null for a read that failed. */
export function alertsOf(r: BlockRead | null): { readonly shown: readonly Alert[]; readonly more: number } | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["alerts"])) return null;
  const all = objs(r.data["alerts"]);
  const shown = all.slice(0, STATE_LIMITS.alerts).map((x) => {
    const until = Date.parse(str(x["until"]) ?? "");
    return {
      headline: { original: str(x["header"]) ?? "", translation: translationOf(x["headerTranslation"]) },
      lines: textsOf(x["lines"]).slice(0, ALERT_LINES),
      until: Number.isNaN(until) ? null : new Date(until),
      families: textsOf(x["sourceFamilies"]),
    };
  });
  return { shown, more: Math.max(0, (num(r.data["total"]) ?? all.length) - shown.length) };
}

/** The publisher's words on the German page, their translation elsewhere; the lines, the end. */
function alertHtml(lang: Lang, x: Alert, now: Date): string {
  const t = BLOCKS_COPY[lang].state.alert;
  const parts = [
    showsOriginal(lang) ? `<span lang="de">${esc(x.headline.original)}</span>` : `<strong>${esc(t.alert)}</strong>`,
    foreignHtml(lang, x.headline) ?? "",
    x.lines.length === 0 ? "" : fillHtml(t.alertLines, { lines: x.lines.map(nameHtml).join(", ") }),
    x.until === null ? "" : esc(fill(t.alertUntil, { t: berlinWhen(lang, x.until, now) })),
  ];
  return `<li>${parts.filter((p) => p !== "").join(" · ")}</li>`;
}

export function alertsBlock(lang: Lang, code: string, r: BlockRead | null, now: Date): string {
  const t = BLOCKS_COPY[lang].state;
  const head = subhead(t.alertsHead);
  const alerts = alertsOf(r);
  if (r === null || alerts === null) return head + failedP(t.sectionFailed);
  const { shown, more } = alerts;
  if (shown.length === 0) return head + noneP(isQuiet(lang, { gap: gapIn(r) }) ? fillHtml(t.alertsNone, { land: nameHtml(landName(lang, code)) }) : esc(BLOCKS_COPY[lang].gap.note));
  const rest = more === 0 ? "" : `<p class="statepage__more">${esc(fill(t.alert.alertsMore, { n: more }))}</p>`;
  const page = landPath("de", code);
  const notes = foreignNotes(lang, shown.map((x) => x.headline), { href: page === null ? null : `${page}#state-rail`, of: t.alertsHead, germanOnly: t.alert.germanOnly }).map((n) => `<p class="statepage__method">${n}</p>`);
  return `${head}<ul class="statepage__alerts">${shown.map((x) => alertHtml(lang, x, now)).join("")}</ul>${rest}${notes.join("")}${foot(lang, r, new Set(shown.flatMap((x) => x.families)))}`;
}
