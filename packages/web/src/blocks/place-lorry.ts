/**
 * The road card's lorry block (Release B: `listRoadConditions` include=lorry, the answer's `data.lorry`), as prod
 * 0.11.7's place card printed it (2.2.6, #638-#641, #586, #943, #1063, #1193): per publisher's network one block of
 * the restrictions a driver acts on, each with its street and distance, one closing count and the no-all-clear; an ODbL
 * database's credit lines inside its own block (K7.1, K5.2); the priority network's roads; the long-lorry network with
 * the ordinance named as what binds. Nothing when the answer carries no lorry part (an API before Release B).
 */
import { PAGE_ROWS, pagedRows } from "../lib/card-rows.js";
import { esc } from "@viafrei/design";
import type { Attribution } from "../home/germany-now.js";
import { creditLine } from "../home/tiles-render.js";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { contextOf, sourceNameOf, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { lorryOfferHtml, lorryWhatHtml } from "./motorway-along.js";
import { distanceText } from "./place-fuel.js";
import { mapPart } from "./map-app.js";
import { showsOriginal } from "../i18n/original.js";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const strs = (v: unknown): readonly string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s !== "") : []);
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;

/** The radius the API counts a network's restrictions and priority sections in (`groups`, `kinds`, `priority`: 5 km). */
const LORRY_RADIUS_KM = 5;
/** Each network's publisher as the block names it (prod's `LORRY_PUBLISHER`); any other network by the names its credit lines give, never the API's `publisher` (a dataset title). */
const NETWORK_PUBLISHER: Readonly<Record<string, string>> = { sevas: "NRW.Mobidrom (SEVAS)", ivm: "ivm Frankfurt RheinMain", hb: "VMZ Bremen" };
/** The names inside the lorry copy, kept as names on a translated page (#449). */
const LORRY_NAMES = /LKWÜberlStVAusnV|VMZ Bremen/gu;
/** A heavy-transport network is no lorry priority network (#570): its own line. */
const HEAVY = "heavy_transport";
/** Hamburg's long-lorry roads, permitted since 2015 (prod's `lorry_hh_langlkw`). */
const HH_LONG = "lorry_hh_langlkw";

/** A template with HTML slots: the template escaped, the slots put in as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>): string {
  const keys = Object.keys(slots);
  let out: string = esc(fill(template, Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`]))));
  Object.values(slots).forEach((v, i) => {
    out = out.replace(`\u0000${String(i)}\u0000`, () => v);
  });
  return out;
}

/** The day VMZ Bremen's files were read, as the condition states it: "18.10.2026" on the German page, ISO elsewhere. */
function readDate(lang: Lang, at: string): string {
  const iso = dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
  if (lang !== "de") return iso;
  const [y, m, d] = iso.split("-");
  return `${d ?? ""}.${m ?? ""}.${y ?? ""}`;
}

/** What the road card's lorry part gives the card: its block, and which families its blocks credit inside themselves. */
export type PlaceLorry = {
  readonly html: string;
  /** The families credited inside a block (an ODbL database's lines, K7.1): never again in the card's foot (#1193). */
  readonly inBlock: ReadonlySet<string>;
  /** The block's credit lines, so the foot's short sources line names their publishers too (#1120). */
  readonly inBlockCredits: string;
  /** The families of facts shown outside every block's own lines: credited in the card's foot. */
  readonly foot: readonly string[];
};

const NONE: PlaceLorry = { html: "", inBlock: new Set(), inBlockCredits: "", foot: [] };

/** One listed restriction: what, where (street, town, direction), how far. */
function itemHtml(lang: Lang, x: Record<string, unknown>): string {
  const q = BLOCKS_COPY[lang].mw.lorry.quote;
  const where = [str(x["street"]), str(x["municipality"])].filter((s): s is string => s !== null).join(", ");
  const direction = str(x["direction"]);
  // the direction it applies in, the city's words verbatim (#843, data-steward condition C3)
  const dir = direction === null ? "" : fillHtml(BLOCKS_COPY[lang].place.lorry.direction, { dir: `${esc(q[0] ?? "")}${nameHtml(direction)}${esc(q[1] ?? "")}` });
  const whereHtml = [where === "" ? "" : nameHtml(where), dir].filter((s) => s !== "").join(", ");
  const m = num(x["distanceM"]);
  const wherePart = whereHtml === "" ? "" : ` — ${whereHtml}`;
  const distPart = m === null ? "" : `, ${esc(distanceText(lang, m))}`;
  const mapHtml = isObj(x["location"]) ? mapPart(lang, num(x["location"]["lat"]), num(x["location"]["lon"])) : "";
  return `<li>${lorryWhatHtml(lang, x)}${wherePart}${distPart}${mapHtml}</li>`;
}

/** A road card's lorry block from its answer's `data.lorry`; nothing when the answer has none, or no network covers the point. */
export function placeLorry(lang: Lang, r: BlockRead): PlaceLorry {
  const lorry = isObj(r.data) ? r.data["lorry"] : undefined;
  if (!isObj(lorry)) return NONE;
  const l = BLOCKS_COPY[lang].place.lorry;
  const n = (x: number): string => numberFormat(TAGS[lang]).format(x);
  const ctx = contextOf(lang, r);
  const row = (f: string): Attribution | undefined => r.meta.attribution.find((a) => a.family === f);
  const odbl = (f: string): boolean => /ODbL/u.test(row(f)?.licence ?? "");
  const names = (t: string): string => (showsOriginal(lang) ? esc(t) : esc(t).replace(LORRY_NAMES, (x) => nameHtml(x)));
  const networks = arr(lorry["networks"]).filter((g) => g["covered"] === true);
  const inBlock = new Set<string>();
  const foot = new Set<string>();
  let banNote = false;
  const blocks = networks.flatMap((g) => {
    const total = arr(g["groups"]).reduce((a, x) => a + (num(x["count"]) ?? 0), 0);
    const unnamed = arr(g["groups"]).reduce((a, x) => a + (num(x["unnamed"]) ?? 0), 0);
    const credited = strs(g["creditedFamilies"]);
    const network = str(g["network"]) ?? "";
    const who =
      NETWORK_PUBLISHER[network] ??
      ([...new Set(strs(g["coveredFamilies"]).flatMap((f) => (row(f) === undefined ? [] : [sourceNameOf(row(f)!)])))].join(", ") || network);
    // an ODbL database's credit lines sit inside its block (K7.1, K5.2); the network's other families in the foot
    const own = credited.filter(odbl);
    for (const f of own) inBlock.add(f);
    for (const f of credited.filter((f) => !odbl(f))) foot.add(f);
    const lines = own.flatMap((f) => (row(f) === undefined ? [] : [creditLine(ctx, row(f)!)])).join("");
    const credits = lines === "" ? "" : `<footer class="pcard__lorry-credit">${lines}</footer>`;
    const km = esc(n(LORRY_RADIUS_KM));
    // a publisher that covers the place and lists nothing here says so — never silence, never an all-clear (#641)
    if (total === 0) return [{ html: `<li class="pcard__lorry-db">${fillHtml(l.noneListed, { km, who: nameHtml(who) })}${credits}`, dbs: strs(g["odblDatabases"]), lines }];
    const listed = arr(g["restrictions"]);
    if (listed.some((x) => x["kind"] === "hgv_ban" && x["sign"] == null && x["value"] == null)) banNote = true;
    const head = strs(g["odblDatabases"]).length > 0 ? `${nameHtml(who)}, ${esc(l.odblHeld)}` : nameHtml(who);
    const items = listed.map((x) => itemHtml(lang, x));
    // #943 (K5.5): the entries in range it does not list, and how many of them name no street
    const more = total - listed.length;
    const closing = more <= 0 ? "" : listed.length === 0 ? fill(l.unnamedOnly, { n: n(more) }) : unnamed <= 0 ? fill(l.more, { n: n(more) }) : `${fill(l.more, { n: n(more) })}, ${fill(l.moreUnnamed, { m: n(unnamed) })}`;
    const tail = `${closing === "" ? "" : `${esc(closing)}. `}${esc(l.notAllClear)}`;
    return [{ html: `<li class="pcard__lorry-db">${fillHtml(l.block, { km, who: head })}${items.length === 0 ? "" : pagedRows(lang, items, '<ul class="pcard__list">', PAGE_ROWS, `pcard-lorry-${network}-rest`)}<p class="pcard__note">${tail}</p>${credits}`, dbs: strs(g["odblDatabases"]), lines }];
  });
  // #1063 (F2/F3): the § 4.6 offer once on the card — inside its block when it is the card's only ODbL database
  const dbs = [...new Set(blocks.flatMap((b) => b.dbs))];
  const inBlockOffer = dbs.length === 1 && blocks.filter((b) => b.dbs.length === 1).length === 1;
  const items = blocks.map((b) => `${b.html}${inBlockOffer && b.dbs.length === 1 ? lorryOfferHtml(lang, b.dbs) : ""}</li>`);
  // the priority network: SEVAS names the streets its routes use (#943 AC 4); any other network keeps its nearest section
  const byNearest = (a: Record<string, unknown>, b: Record<string, unknown>): number => (num(a["nearestM"]) ?? Infinity) - (num(b["nearestM"]) ?? Infinity);
  const priority = networks.flatMap((g) => arr(g["priority"]).map((p) => ({ p, network: str(g["network"]) })));
  const named = priority.filter(({ p, network }) => network === "sevas" && p["category"] !== HEAVY && strs(p["streets"]).length > 0).map(({ p }) => p).sort(byNearest);
  const plain = priority.filter(({ p }) => p["category"] !== HEAVY && !named.includes(p)).map(({ p }) => p).sort(byNearest);
  const heavy = priority.filter(({ p }) => p["category"] === HEAVY).map(({ p }) => p).sort(byNearest);
  for (const { p } of priority) if (typeof p["sourceFamily"] === "string" && !inBlock.has(p["sourceFamily"])) foot.add(p["sourceFamily"]);
  const near = (p: Record<string, unknown> | undefined): string => esc(distanceText(lang, num(p?.["nearestM"]) ?? 0));
  if (named.length > 0) items.push(`<li>${fillHtml(l.priorityRoads, { roads: [...new Set(named.flatMap((p) => strs(p["streets"])))].map(nameHtml).join(", "), d: near(named[0]) })}</li>`);
  if (plain.length > 0) items.push(`<li>${fillHtml(l.priority, { d: near(plain[0]) })}</li>`);
  if (heavy.length > 0) items.push(`<li>${fillHtml(l.heavyTransport, { d: near(heavy[0]) })}</li>`);
  const notes: string[] = [];
  const long = arr(lorry["longLorryRoads"]);
  if (long.length > 0) {
    const roads = long.map((x) => `${nameHtml(str(x["road"]) ?? "")}${x["sourceFamily"] === HH_LONG ? ` (${esc(l.hamburg2015)})` : ""} ${esc(distanceText(lang, num(x["nearestM"]) ?? 0))}`).join(", ");
    items.push(`<li>${fillHtml(l.long, { roads })}</li>`);
    notes.push(names(l.binding));
    // BASt's notice whenever a BASt row is shown
    if (long.some((x) => typeof x["sourceFamily"] === "string" && x["sourceFamily"].includes("bast"))) notes.push(names(l.notice));
    for (const f of strs(lorry["longCreditedFamilies"])) foot.add(f);
  }
  // VMZ Bremen's condition, with the day its files were read, whenever a Bremen block is on the card (#641)
  const hb = networks.find((g) => g["network"] === "hb");
  const hbRead = hb === undefined ? null : str(arr(hb["readDates"])[0]?.["readAt"]);
  if (hbRead !== null) notes.push(names(fill(l.hbCondition, { date: readDate(lang, hbRead) })));
  // a ban whose scope is not stated is information, not legal advice (#586)
  if (banNote) notes.push(esc(l.banNote));
  if (heavy.length > 0) notes.push(names(l.heavyTransportNote));
  if (items.length === 0) return NONE;
  const note = notes.length === 0 ? "" : `<p class="pcard__note">${notes.join(" ")}</p>`;
  const offers = inBlockOffer ? "" : lorryOfferHtml(lang, dbs);
  for (const f of inBlock) foot.delete(f);
  return {
    html: `<div class="pcard__lorry"><p class="pcard__subhead">${esc(l.head)}</p>${pagedRows(lang, items, '<ul class="pcard__list">', PAGE_ROWS, "pcard-lorry-rest")}${note}${offers}</div>`,
    inBlock,
    inBlockCredits: blocks.map((b) => b.lines).join(""),
    foot: [...foot],
  };
}
