/** The share-alike parking databases of a motorway's answer, each in a block of its own under its own credit and licence. */
import { esc } from "@viafrei/design";
import { type BlockRead, creditedFamilies, sourceNameOf } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { facilityName } from "../../blocks/motorway-around.js";
import { pointOf } from "../../blocks/osm-near.js";
import { pagedRows } from "../../lib/card-rows.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { nameHtml } from "../../shared/html.js";
import { isObj, nonBlank, num } from "../../shared/json.js";
import { ADAPTER_LICENCE } from "../../site/adapter-licence.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { CARD_FIRST } from "./layer-rows.js";
import { PARKING_KIND, readingHtml } from "./parking-rows.js";

/**
 * M11 (today's `shareAlikeBlockHtml`): the share-alike parking databases the motorway read lists among its sites, each
 * held apart in a block of its own — its head, its rows, its own credit lines and its licence's sentence (the ODbL § 4.6
 * offer beside Trucklounge's rows, the CC BY-SA sentence and our adapter licence beside P+R NRW's) — never in the main
 * list, never counted by its chips. A family is one when the read's own credit row says share-alike. Two databases have
 * words of their own; any other stands under the name and the licence its credit line gives, each family a block.
 */
const SHARE_ALIKE_DB: Readonly<Record<string, "trucklounge" | "nrw_pr">> = { park_trucklounge_static: "trucklounge", park_trucklounge_dyn: "trucklounge", park_nrw_pr: "nrw_pr" };

const SHARE_ALIKE_NAMES = { trucklounge: { db: "Trucklounge Ecopark", lic: "ODbL 1.0" }, nrw_pr: { db: "P+R NRW", lic: "CC BY-SA" } } as const;

/** A row's share-alike database, when its family is one and the read credits that family as share-alike. */
export function shareAlikeOf(r: BlockRead, x: Record<string, unknown>): string | null {
  const fam = nonBlank(x["sourceFamily"]) ?? "";
  return r.meta.attribution.some((a) => a.family === fam && a.shareAlike === true) ? (SHARE_ALIKE_DB[fam] ?? fam) : null;
}

/** The share-alike databases the rows come from: the two with words of their own first, then the others by their id. */
export function shareAlikeDbs(r: BlockRead, rows: readonly Record<string, unknown>[]): readonly string[] {
  const all = new Set(rows.flatMap((x) => shareAlikeOf(r, x) ?? []));
  const own = Object.keys(SHARE_ALIKE_NAMES).filter((d) => all.has(d));
  return [...own, ...[...all].filter((d) => !own.includes(d)).sort((a, b) => (a < b ? -1 : 1))];
}

type OwnDb = keyof typeof SHARE_ALIKE_NAMES;

const isOwnDb = (db: string): db is OwnDb => Object.hasOwn(SHARE_ALIKE_NAMES, db);

/** What a database's block says of it: its name, its licence, its head, and which sentence that licence owes. */
function shareAlikeWords(lang: Lang, r: BlockRead, db: string): { readonly db: string; readonly lic: string; readonly head: string; readonly owes: "odbl" | "by-sa" | "line" } {
  const sa = BLOCKS_COPY[lang].mw.parking.sa;
  if (isOwnDb(db)) return { ...SHARE_ALIKE_NAMES[db], ...(db === "trucklounge" ? { head: sa.headTrucklounge, owes: "odbl" } : { head: sa.headNrwPr, owes: "by-sa" }) };
  const a = r.meta.attribution.find((x) => x.family === db);
  const lic = a?.licence ?? "";
  // any other share-alike licence: the credit line itself links its text
  return { db: a === undefined ? db : sourceNameOf(a), lic, head: sa.headOther, owes: /ODbL|Open Database Licen[cs]e/u.test(lic) ? "odbl" : /CC BY-SA/u.test(lic) ? "by-sa" : "line" };
}

/** One share-alike database's block: its rows with their own occupancy words (P+R NRW's never carried). */
export function shareAlikeBlockHtml(lang: Lang, r: BlockRead, db: string, rows: readonly Record<string, unknown>[], now: Date): string {
  const c = BLOCKS_COPY[lang];
  const sa = c.mw.parking.sa;
  const p = c.place.parking;
  const items = rows.map((x) => {
    const kind = p.kind[PARKING_KIND[nonBlank(x["kind"]) ?? ""] ?? "other"];
    const name = facilityName(lang, nonBlank(x["name"]));
    const occ = isObj(x["occupancy"]) ? x["occupancy"] : null;
    const total = occ === null ? null : num(occ["total"]);
    const truck = num(x["capacityTruck"]);
    const reading = db === "nrw_pr" ? esc(c.place.sa.notCarried) : readingHtml(lang, occ, now).html || esc(sa.notHeld);
    const at = pointOf(x["location"]);
    const parts = [`<strong>${esc(kind)}</strong>`, name === null ? "" : nameHtml(name), total === null ? "" : esc(fill(p.spaces, { n: total })), truck === null || truck <= 0 ? "" : esc(fill(p.truck, { n: truck })), reading].filter((t) => t !== "");
    return `<li>${parts.join(" · ")}${mapPart(lang, at?.lat, at?.lon)}</li>`;
  });
  const own = shareAlikeWords(lang, r, db);
  const cls = isOwnDb(db) ? db : "other";
  const names = { db: nameHtml(own.db), lic: nameHtml(own.lic) };
  const head = own.head;
  const link = `<a href="${esc(pathFor("impressum", lang))}">${esc(c.mw.parking.offerLink)}</a>`;
  const licence =
    own.owes === "line"
      ? ""
      : own.owes === "odbl"
      ? `<p class="tile__licence">${fill(esc(sa.offer), { ...names, link })}</p>`
      : `<p class="tile__licence" lang="${lang}">${fill(esc(c.place.sa.adapter), names)} <a href="${esc(ADAPTER_LICENCE.url)}" rel="license noopener noreferrer">${esc(ADAPTER_LICENCE.name)}</a></p>`;
  // Trucklounge's readings are a feed of their own, with its own ODbL line; P+R NRW's rows never carry a reading
  const families = db === "nrw_pr" ? new Set(rows.map((x) => nonBlank(x["sourceFamily"]) ?? "")) : creditedFamilies(r, rows);
  return `<div class="pcard__osm pcard__sa pcard__sa--${cls}"><p class="pcard__note"><strong>${fill(esc(head), names)}</strong></p>${pagedRows(lang, items, '<ul class="pcard__list">', CARD_FIRST)}${creditsFor(lang, r, families)}${licence}</div>`;
}
