/** A lorry restriction in the page's words, and the ODbL offer of the networks: a motorway's card and a place's say them. */
import { esc } from "@viafrei/design";
import { strOr } from "../features/motorway/along-parts.js";
import { TAGS } from "../lib/dates.js";
import { numberFormat } from "../lib/intl-formats.js";
import { fillHtml, nameHtml } from "../shared/html.js";
import { nonBlank, num } from "../shared/json.js";
import { type Lang, pathFor } from "../site/pages.js";
import { BLOCKS_COPY, fill } from "./copy.js";

type LorryKindWord = keyof (typeof BLOCKS_COPY)["de"]["mw"]["lorry"]["kind"];

/** The networks' own kind names, put to the words today's page has for them; a kind it has no word for is "other". */
const LORRY_KIND_ALIAS: Readonly<Record<string, LorryKindWord>> = {
  height: "max_height",
  weight: "max_weight",
  width: "max_width",
  length: "max_length",
  axle_load: "max_axle_load",
  ban: "hgv_ban",
  hazmat: "hazmat_ban",
};

/** The kinds with a measured limit: one published without a figure is "value not stated", never zero. */
const MEASURED: ReadonlySet<LorryKindWord> = new Set(["max_weight", "max_axle_load", "max_width", "max_height", "max_length", "hgv_ban"]);

export function lorryKindOf(kind: string): LorryKindWord {
  const words = BLOCKS_COPY.de.mw.lorry.kind;
  if (Object.hasOwn(words, kind)) return kind as LorryKindWord;
  return LORRY_KIND_ALIAS[kind] ?? "other";
}

/** A restriction's kind and value as today's card prints it ("Durchfahrtshöhe 3,8 m"), with its additional signs. */
export function lorryWhatHtml(lang: Lang, x: Record<string, unknown>): string {
  const l = BLOCKS_COPY[lang].mw.lorry;
  const kind = lorryKindOf(strOr(x["kind"], "other"));
  const word = l.kind[kind];
  const value = num(x["value"]);
  const unit = nonBlank(x["unit"]);
  const sign = nonBlank(x["sign"]);
  let what: string;
  if (kind === "other") what = esc(sign === null ? word : `${word} ${sign}`);
  else if (value === null || unit === null) {
    const scopeUnstated = kind === "hgv_ban" && sign === null;
    what = scopeUnstated ? `${esc(word)} (${esc(l.banScopeNotStated)})` : MEASURED.has(kind) ? `${esc(word)} (${esc(l.notStated)})` : esc(word);
  } else {
    const v = `${numberFormat(TAGS[lang], { maximumFractionDigits: 2 }).format(value)} ${unit}`;
    const signNo = sign !== null && /^\d{3,4}(-\d+)?$/u.test(sign.trim()) ? ` (${fill(l.signNo, { sign: sign.trim() })})` : "";
    what = esc(kind === "hgv_ban" ? `${fill(l.hgvOver, { kind: word, v })}${signNo}` : `${word} ${v}`);
  }
  const signs = (Array.isArray(x["additionalSigns"]) ? (x["additionalSigns"] as unknown[]) : []).filter((s): s is string => typeof s === "string" && s.trim() !== "");
  return what + signs.map((s) => `, ${fillHtml(l.additionalSign, { text: l.quote.map((q) => esc(q)).join(nameHtml(s.trim())) })}`).join("");
}

/** The ODbL offer of the networks' derived databases (today's `lorryOfferHtml`), the Impressum linked. */
export function lorryOfferHtml(lang: Lang, dbs: readonly string[]): string {
  if (dbs.length === 0) return "";
  const l = BLOCKS_COPY[lang].mw.lorry;
  const link = `<a href="${esc(pathFor("impressum", lang))}">${esc(BLOCKS_COPY[lang].mw.parking.offerLink)}</a>`;
  const q = (d: string): string => l.quote.join(d);
  const text =
    dbs.length === 1
      ? fill(l.odblOffer, { db: dbs.join(""), link: "\u0000" })
      : fill(l.odblOfferMany, { dbs: `${dbs.slice(0, -1).map(q).join(", ")} ${l.and} ${dbs.slice(-1).map(q).join("")}`, link: "\u0000" });
  return `<p class="tile__licence">${esc(text).replace("\u0000", () => link)}</p>`;
}
