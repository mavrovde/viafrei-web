/** The card of the lifts and escalators, and their counts for the page's first block and chips. */
import { esc, PAGE_HEAD_COPY } from "@viafrei/design";
import { type BlockRead, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { PAGE_ROWS, pagedRows, PHONE_ROWS } from "../../lib/card-rows.js";
import { fillHtml } from "../../shared/html.js";
import { int, isObj } from "../../shared/json.js";
import { foreignHtml, foreignNotes } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { card, footOf, germanCard, headSign, leadP } from "./card-parts.js";
import { liftListsOf, type LiftRow, liftRowOf, type LiftWords, translatedTexts } from "./lift-view.js";

/** The lifts read's counts: out of service, and all; null when it failed. */
export function liftCountsOf(lifts: BlockRead | null): { readonly out: number; readonly units: number } | null {
  const counts = lifts !== null && isObj(lifts.data) && isObj(lifts.data["counts"]) ? lifts.data["counts"] : null;
  if (counts === null) return null;
  const out = int(counts["inactive"]) ?? 0;
  return { out, units: out + (int(counts["active"]) ?? 0) + (int(counts["unknown"]) ?? 0) };
}

const LIFT_SYM: Readonly<Record<string, string>> = { elevator: "🛗", escalator: "↗", travelator: "→" };
const symHtml = (s: string): string => `<span class="stpage__sym" aria-hidden="true">${s}</span>`;
/** A row's words; a translation stands plain, the note under the list says it is automatic. */
const wordsHtml = (lang: Lang, w: LiftWords): string => ("text" in w ? esc(w.text) : (foreignHtml(lang, w.foreign, { marked: false }) ?? ""));

function stateHtml(lang: Lang, state: LiftRow["state"]): string {
  const l = BLOCKS_COPY[lang].station.live;
  if (state === "inactive") return `<strong class="stlive__out">${symHtml("⛔")}${esc(l.platformLift.out)}</strong>`;
  if (state === "active") return `<span class="stlive__ok">${symHtml("✓")}${esc(l.platformLift.ok)}</span>`;
  return `<span>${symHtml("?")}${esc(l.liftUnknown)}</span>`;
}

function liftHtml(lang: Lang, x: LiftRow): string {
  const l = BLOCKS_COPY[lang].station.live;
  const kinds = l.liftKind as Readonly<Record<string, string>>;
  const place = x.place === null ? "" : `${wordsHtml(lang, x.place)}: `;
  const reason = x.reason === null ? "" : ` · ${fillHtml(l.liftReason, { r: wordsHtml(lang, x.reason) })}`;
  return `<li class="stlive__lift stlive__lift--${x.state}">${symHtml(LIFT_SYM[x.kind] ?? "▪")}<strong>${esc(kinds[x.kind] ?? kinds["other"] ?? x.kind)}</strong> ${place}${stateHtml(lang, x.state)}${reason}</li>`;
}

/** The lifts and escalators (`listStationFacilities`): out of service first (the API's order), each with its state. */
export function liftsCard(lang: Lang, r: BlockRead | null, slug: string | null, now: Date): string {
  const l = BLOCKS_COPY[lang].station.live;
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["facilities"])) return card(lang, "lifts", l.liftsTitle, leadP(l.liftsError));
  const answered = r.data["facilities"].filter(isObj);
  if (answered.length === 0) return card(lang, "lifts", l.liftsTitle, leadP(l.liftsNone) + staleHtml(lang, r, now), footOf(lang, r), false, headSign(lang, r, now));
  const counts = liftCountsOf(r) ?? { out: 0, units: 0 };
  const { open, working, out } = liftListsOf(answered.map((x) => liftRowOf(lang, x)));
  const list = '<ul class="stpage__list stlive__lifts">';
  const items = (xs: readonly LiftRow[]): readonly string[] => xs.map((x) => liftHtml(lang, x));
  const openHtml = open.length === 0 ? "" : pagedRows(lang, items(open), list, Math.max(PAGE_ROWS, out), "station-lifts-rest", PHONE_ROWS < 1 ? 0 : Math.max(PHONE_ROWS, out));
  const fold =
    working.length === 0
      ? ""
      : `<details class="pcard__more"><summary class="pcard__moresum">${esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: `${String(working.length)} ${l.platformLift.ok}` }))}</summary><div class="pcard__morebody">${list}${items(working).join("")}</ul></div></details>`;
  const notes = foreignNotes(lang, translatedTexts([...working, ...open]), { href: germanCard(slug, "lifts"), of: l.liftsTitle, germanOnly: "" }).map((n) => `<p class="pcard__note">${n}</p>`).join("");
  const body = leadP(fill(l.liftsLead, { n: counts.units })) + openHtml + fold + notes + staleHtml(lang, r, now);
  return card(lang, "lifts", l.liftsTitle, body, footOf(lang, r, answered.map((x) => x["sourceFamily"])), counts.out > 0, headSign(lang, r, now));
}
