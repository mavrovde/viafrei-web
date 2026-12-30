/**
 * The share-alike parking databases of a motorway's answer (M11), each held apart in a block of its own: its head, its
 * rows, its own credit lines and its licence's sentence, never in the main list and never counted by its chips. A family is
 * one when the answer's own credit row says share-alike. Two databases have words of their own; any other stands under the
 * name and the licence its credit line gives, each family a block.
 */
import { esc } from "@viafrei/design";
import { type BlockRead, creditedFamilies, sourceNameOf, statedFamilies } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { mapPart } from "../../blocks/map-app.js";
import { pointOf } from "../../blocks/osm-near.js";
import { pagedRows } from "../../lib/card-rows.js";
import { adapterHtml, creditsFor } from "../../shared/answer-credits.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank } from "../../shared/json.js";
import { type Lang, pathFor } from "../../site/pages.js";
import { factsHtml, nowHtml } from "../facts/html.js";
import { siteFacts } from "../place/parking-rows.js";
import type { Row } from "./along-parts.js";
import { CARD_FIRST } from "./layer-rows.js";
import { readingHtml, readingOf, siteParts, truckText } from "./parking-rows.js";

const DB_OF_FAMILY: Readonly<Record<string, OwnDb>> = { park_trucklounge_static: "trucklounge", park_trucklounge_dyn: "trucklounge", park_nrw_pr: "nrw_pr" };
/** The databases with words of their own, in the order they stand. `readings`: whether its rows carry one. */
const OWN_DBS = {
  trucklounge: { name: "Trucklounge Ecopark", licence: "ODbL 1.0", head: "headTrucklounge", owes: "odbl", readings: true },
  nrw_pr: { name: "P+R NRW", licence: "CC BY-SA", head: "headNrwPr", owes: "by-sa", readings: false },
} as const;
type OwnDb = keyof typeof OWN_DBS;
const isOwnDb = (id: string): id is OwnDb => Object.hasOwn(OWN_DBS, id);

/** Which sentence a licence owes: the ODbL § 4.6 offer, the CC BY-SA sentence with the licence of what we adapt, or none beside its credit line, which links its text. */
type Owed = "odbl" | "by-sa" | "line";
const owedBy = (licence: string): Owed => (/ODbL|Open Database Licen[cs]e/u.test(licence) ? "odbl" : /CC BY-SA/u.test(licence) ? "by-sa" : "line");

export type ShareAlikeDb = {
  readonly id: string;
  readonly name: string;
  readonly licence: string;
  readonly head: keyof (typeof BLOCKS_COPY)["de"]["mw"]["parking"]["sa"];
  readonly owes: Owed;
  readonly readings: boolean;
  readonly rows: readonly Row[];
};

/** The answer's sites, split: the operators' own list, and each share-alike database, the two with words of their own first, then the others by their id. */
export function splitShareAlike(r: BlockRead, sites: readonly Row[]): { readonly own: readonly Row[]; readonly dbs: readonly ShareAlikeDb[] } {
  const shareAlike = new Set(r.meta.attribution.filter((a) => a.shareAlike === true).map((a) => a.family));
  const idOf = (x: Row): string | null => {
    const family = nonBlank(x["sourceFamily"]) ?? "";
    return shareAlike.has(family) ? (DB_OF_FAMILY[family] ?? family) : null;
  };
  const ids = new Set(sites.flatMap((x) => idOf(x) ?? []));
  const own = Object.keys(OWN_DBS).filter((id) => ids.has(id));
  const others = [...ids].filter((id) => !isOwnDb(id)).sort((a, b) => (a < b ? -1 : 1));
  return { own: sites.filter((x) => idOf(x) === null), dbs: [...own, ...others].map((id) => ({ ...dbOf(r, id), id, rows: sites.filter((x) => idOf(x) === id) })) };
}
function dbOf(r: BlockRead, id: string): Omit<ShareAlikeDb, "id" | "rows"> {
  if (isOwnDb(id)) return OWN_DBS[id];
  const credit = r.meta.attribution.find((a) => a.family === id);
  const licence = credit?.licence ?? "";
  return { name: credit === undefined ? id : sourceNameOf(credit), licence, head: "headOther", owes: owedBy(licence), readings: true };
}

function owedHtml(lang: Lang, db: ShareAlikeDb): string {
  if (db.owes === "line") return "";
  if (db.owes === "by-sa") return adapterHtml(lang, db.name, db.licence);
  const p = BLOCKS_COPY[lang].mw.parking;
  return `<p class="tile__licence">${fillHtml(p.sa.offer, { db: nameHtml(db.name), lic: nameHtml(db.licence), link: `<a href="${esc(pathFor("impressum", lang))}">${esc(p.offerLink)}</a>` })}</p>`;
}

/** One share-alike database's block: its rows with their own occupancy words (where its rows carry a reading at all). */
export function shareAlikeBlockHtml(lang: Lang, r: BlockRead, db: ShareAlikeDb, now: Date): string {
  const c = BLOCKS_COPY[lang];
  const items = db.rows.map((x) => {
    const reading = db.readings ? readingHtml(lang, readingOf(x["occupancy"]), now) || esc(c.mw.parking.sa.notHeld) : esc(c.place.sa.notCarried);
    const at = pointOf(x["location"]);
    const facts = siteFacts(x, true, now);
    return `<li>${[...siteParts(lang, x, x["occupancy"]), truckText(lang, x), reading].filter((t) => t !== "").join(" · ")}${mapPart(lang, at?.lat, at?.lon)}${nowHtml(lang, facts, now)}${factsHtml(lang, facts, now)}</li>`;
  });
  const head = fillHtml(c.mw.parking.sa[db.head], { db: nameHtml(db.name), lic: nameHtml(db.licence) });
  // a reading may come from a feed of its own, with its own line
  const own = new Set(db.rows.map((x) => nonBlank(x["sourceFamily"]) ?? ""));
  const [families, stated] = db.readings ? [creditedFamilies(r, db.rows), statedFamilies(db.rows)] : [own, own];
  return `<div class="pcard__osm pcard__sa pcard__sa--${isOwnDb(db.id) ? db.id : "other"}"><p class="pcard__note"><strong>${head}</strong></p>${pagedRows(lang, items, '<ul class="pcard__list">', CARD_FIRST)}${creditsFor(lang, r, families, stated)}${owedHtml(lang, db)}</div>`;
}
