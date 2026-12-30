/** The index of the sixteen Länder: their map and their list, each a link with its lamp in words and its counts. */
import { esc, PAGE_HEAD_COPY, statusLamp, type StatusLamp } from "@viafrei/design";
import { atOf, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { gapIn, type Known, saidOr } from "../../blocks/quiet.js";
import { VG2500, VG2500_CREDIT_DE } from "../../generated/vg2500.js";
import { isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { withEntryLink } from "../../site/source-entry.js";
import { statePath } from "../../site/states.js";
import { oneDecimal } from "../map/path.js";
import { type KindCounts, lampOf, landNowOf } from "./counts.js";
import { landName, LANDS } from "../../shared/lands.js";
import { foot, honestP, link, methodP, roadFamilies } from "./parts.js";
import { STATE_LIMITS } from "./rules.js";

/** One Land of the index; `counts` null when its answer states none; `known`: what its answer says before it may be told quiet. */
export type IndexRow = { readonly code: string; readonly slug: string; readonly lamp: StatusLamp; readonly counts: KindCounts | null; readonly known: ((lang: Lang) => Known) | null };

/** The sixteen in order, each with what its read (`rows`, the same order) says; a Land that did not answer, or whose answer is old, is unknown. */
export const indexRowsOf = (rows: readonly (BlockRead | null)[]): readonly IndexRow[] =>
  LANDS.map(({ code, slug }, i) => {
    const r = rows[i] ?? null;
    if (r === null || r.stale) return { code, slug, lamp: "unknown", counts: null, known: null };
    const now = landNowOf(r, atOf(r));
    return { code, slug, lamp: isObj(r.data) ? lampOf(r.data["lamp"]) : "unknown", counts: now.counts, known: now.known };
  });

/**
 * #1182 AC 5: one link at each Land's label point, its lamp's colour on the dot AND its lamp's word in the link's name,
 * so the map is usable by keyboard (each link is a tab stop) and readable without colour; the list under it says the
 * same in text. The asset names the Länder in German.
 */
function mapHtml(lang: Lang, rows: readonly IndexRow[]): string {
  const links = rows.flatMap((l) => {
    const at = VG2500.lands.find((x) => x.name === landName("de", l.code));
    if (at === undefined) return [];
    const name = landName(lang, l.code);
    return [
      `<a href="${esc(statePath(lang, l.slug))}" aria-label="${esc(`${name}: ${PAGE_HEAD_COPY[lang].lamp[l.lamp]}`)}">` +
        `<circle class="stmap-lamp stmap-lamp--${l.lamp}" cx="${oneDecimal(at.x)}" cy="${oneDecimal(at.y)}" r="9"/>` +
        `<text class="stmap-label" x="${oneDecimal(at.x)}" y="${oneDecimal(at.y + 22)}" text-anchor="middle" translate="no">${esc(name)}</text></a>`,
    ];
  });
  return (
    `<figure class="stmap stmap--index">` +
    `<svg class="stmap__svg" viewBox="0 0 ${String(VG2500.width)} ${String(VG2500.height)}" role="group" aria-label="${esc(BLOCKS_COPY[lang].state.indexMap)}" preserveAspectRatio="xMidYMid meet">` +
    `<path class="mw-land" d="${VG2500.outline}"/><path class="mw-borders" d="${VG2500.borders}"/>${links.join("")}</svg>` +
    `<figcaption><div class="statepage__src">${withEntryLink(lang, VG2500_CREDIT_DE)}</div></figcaption></figure>`
  );
}

/** What a row says after its lamp: its counts, the lamp's reason, or that nothing is reported; what is missing stands once, under the list. */
function saidOf(lang: Lang, l: IndexRow): string {
  if (l.counts === null || l.known === null) return "";
  const known = l.known(lang);
  return saidOr(lang, { ...known, gap: false }, known.gap ? "" : BLOCKS_COPY[lang].state.indexNothing);
}

function rowHtml(lang: Lang, l: IndexRow): string {
  const said = saidOf(lang, l);
  const counts = said === "" ? "" : ` · <span class="stateindex__counts">${esc(said)}</span>`;
  const lamp = `<span class="stateindex__lamp">${esc(PAGE_HEAD_COPY[lang].lamp[l.lamp])}</span>`;
  return `<li class="stateindex__row stateindex__row--${l.lamp}">${String(statusLamp(null))}${link(statePath(lang, l.slug), landName(lang, l.code))} · ${lamp}${counts}</li>`;
}

/** The index from one read per Land; null when none was read. */
export function renderStateIndex(lang: Lang, reads: readonly (BlockRead | null)[]): string | null {
  const read = reads.filter((r): r is BlockRead => r !== null);
  const first = read[0];
  if (first === undefined) return null;
  const t = BLOCKS_COPY[lang].state;
  const rows = indexRowsOf(reads);
  const newest = read.reduce((a, r) => (atOf(r) > atOf(a) ? r : a), first);
  return (
    `<section class="stateindex" id="stateindex"><p class="lead">${esc(t.indexLead)}</p>${mapHtml(lang, rows)}` +
    `<ul class="stateindex__list">${rows.map((l) => rowHtml(lang, l)).join("")}</ul>` +
    (gapIn(...reads) ? honestP(BLOCKS_COPY[lang].gap.note) : "") +
    methodP(fill(t.method, { km: STATE_LIMITS.gemeindeKm })) +
    foot(lang, newest, roadFamilies(newest)) +
    `</section>`
  );
}
