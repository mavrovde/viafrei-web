/**
 * The road card's lorry block (Release B: `listRoadConditions` include=lorry, the answer's `data.lorry`), as prod
 * 0.11.7's place card printed it (2.2.6, #638-#641, #586, #943, #1063, #1193): per publisher's network one block of
 * the restrictions a driver acts on, each with its street and distance, one closing count and the no-all-clear; an ODbL
 * database's credit lines inside its own block (K7.1, K5.2); the priority network's roads; the long-lorry network with
 * the ordinance named as what binds. Nothing when the answer carries no lorry part.
 */
import { overviewOf } from "../lib/sources-line.js";
import { PAGE_ROWS, pagedRows } from "../lib/card-rows.js";
import { esc } from "@viafrei/design";
import type { Attribution } from "../shared/answer-meta.js";
import { creditLines, ownNotesHtml } from "../shared/credit-lines.js";
import type { OwnNote } from "../shared/credit-notes.js";
import { numberFormat } from "../lib/intl-formats.js";
import { berlinDayOf, calendarDay, TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { contextOf, instant, sourceNameOf, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import { lorryOfferHtml, lorryWhatHtml } from "./lorry-words.js";
import { distanceText } from "./place-fuel.js";
import { mapPart } from "./map-app.js";
import { showsOriginal } from "../i18n/original.js";
import { anyText, isObj, num, objs, str, strs } from "../shared/json.js";
import { fillHtml, nameHtml } from "../shared/html.js";


/** The radius the API counts a network's restrictions and priority sections in (`groups`, `kinds`, `priority`: 5 km). */
const LORRY_RADIUS_KM = 5;
/** Each network's publisher as the block names it (prod's `LORRY_PUBLISHER`); any other network by the names its credit lines give, never the API's `publisher` (a dataset title). */
const NETWORK_PUBLISHER: Readonly<Record<string, string>> = { sevas: "NRW.Mobidrom (SEVAS)", ivm: "ivm Frankfurt RheinMain", hb: "VMZ Bremen" };
/** The names inside the lorry copy, kept as names on a translated page (#449). */
const LORRY_NAMES = /LKWÜberlStVAusnV|VMZ Bremen/gu;
/** The bracket with the day the files were read, in Bremen's condition in every language: it goes when no day is known. */
const READ_DAY = / \([^()]*\{date\}[^()]*\)/u;
/** A heavy-transport network is no lorry priority network (#570): its own line. */
const HEAVY = "heavy_transport";
/** Hamburg's long-lorry roads, permitted since 2015 (prod's `lorry_hh_langlkw`). */
const HH_LONG = "lorry_hh_langlkw";


/** What the road card's lorry part gives the card: its block, and which families its blocks credit inside themselves. */
export type PlaceLorry = {
  readonly html: string;
  /** The families credited inside a block (an ODbL database's lines, K7.1): never again in the card's foot (#1193). */
  readonly inBlock: ReadonlySet<string>;
  /** The block's credit lines, so the foot's short sources line names their publishers too (#1120). */
  readonly inBlockCredits: string;
  /** The families of facts shown outside every block's own lines: credited in the card's foot. */
  readonly foot: readonly string[];
  /** The families of networks that list nothing here: asked, none of their data shown. */
  readonly asked: readonly string[];
};

const NONE: PlaceLorry = { html: "", inBlock: new Set(), inBlockCredits: "", foot: [], asked: [] };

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

const sumOf = (rows: readonly Record<string, unknown>[], key: string): number => rows.reduce((a, x) => a + (num(x[key]) ?? 0), 0);

/** VMZ Bremen's condition, with the day its files were read where one is known. */
function bremenCondition(lang: Lang, hb: Readonly<Record<string, unknown>>): string {
  const condition = BLOCKS_COPY[lang].place.lorry.hbCondition;
  const readAt = instant(objs(hb["readDates"])[0]?.["readAt"]);
  return readAt === null ? condition.replace(READ_DAY, "") : fill(condition, { date: calendarDay(berlinDayOf(readAt), lang) });
}

/** A road card's lorry block from its answer's `data.lorry`; nothing when the answer has none, or no network covers the point. */
export function placeLorry(lang: Lang, r: BlockRead): PlaceLorry {
  const lorry = isObj(r.data) ? r.data["lorry"] : undefined;
  if (!isObj(lorry)) return NONE;
  const l = BLOCKS_COPY[lang].place.lorry;
  const n = (x: number): string => numberFormat(TAGS[lang]).format(x);
  const ctx = contextOf(lang, r);
  const row = (f: string): Attribution | undefined => r.meta.attribution.find((a) => a.family === f);
  const rowsOf = (families: readonly string[]): readonly Attribution[] => families.flatMap((f) => row(f) ?? []);
  const names = (t: string): string => (showsOriginal(lang) ? esc(t) : esc(t).replace(LORRY_NAMES, (x) => nameHtml(x)));
  const networks = objs(lorry["networks"]).filter((g) => g["covered"] === true);
  const inBlock = new Set<string>();
  const foot = new Set<string>();
  const asked = new Set<string>();
  let banNote = false;
  const blocks = networks.flatMap((g) => {
    const total = sumOf(objs(g["groups"]), "count");
    const unnamed = sumOf(objs(g["groups"]), "unnamed");
    const credited = strs(g["creditedFamilies"]);
    const network = str(g["network"]) ?? "";
    const who =
      NETWORK_PUBLISHER[network] ??
      ([...new Set(rowsOf(strs(g["coveredFamilies"])).map(sourceNameOf))].join(", ") || network);
    // an ODbL database's credit lines sit inside its block (K7.1, K5.2); the network's other families in the foot
    const own = rowsOf(credited).filter((a) => a.licence.includes("ODbL"));
    for (const a of own) inBlock.add(a.family);
    for (const f of credited) (total === 0 ? asked : foot).add(f);
    const written = creditLines(ctx, own).join("");
    const lines = total === 0 ? overviewOf(written) : written;
    const credits = lines === "" ? "" : `<footer class="pcard__lorry-credit">${lines}</footer>`;
    const km = esc(n(LORRY_RADIUS_KM));
    // a publisher that covers the place and lists nothing here says so — never silence, never an all-clear (#641)
    if (total === 0) return [{ html: `<li class="pcard__lorry-db">${fillHtml(l.noneListed, { km, who: nameHtml(who) })}${credits}`, dbs: strs(g["odblDatabases"]), lines }];
    const listed = objs(g["restrictions"]);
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
  const items = blocks.map((b) => `${b.html}${inBlockOffer ? lorryOfferHtml(lang, b.dbs) : ""}</li>`);
  // the priority network: SEVAS names the streets its routes use (#943 AC 4); any other network keeps its nearest section
  const priority = networks
    .flatMap((g) => objs(g["priority"]).flatMap((p) => {
      const m = num(p["nearestM"]);
      return m === null ? [] : [{ p, m, network: str(g["network"]) }];
    }))
    .sort((a, b) => a.m - b.m);
  const heavy = priority.filter(({ p }) => p["category"] === HEAVY);
  const roads = priority.filter((x) => !heavy.includes(x));
  const named = roads.filter(({ p, network }) => network === "sevas" && strs(p["streets"]).length > 0);
  const plain = roads.filter((x) => !named.includes(x));
  for (const f of priority.flatMap(({ p }) => anyText(p["sourceFamily"]) ?? [])) foot.add(f);
  // a kind of section is said once, with the way to its nearest
  const say = (sections: typeof priority, line: (d: string) => string): void => {
    const [nearest] = sections;
    if (nearest !== undefined) items.push(`<li>${line(esc(distanceText(lang, nearest.m)))}</li>`);
  };
  say(named, (d) => fillHtml(l.priorityRoads, { roads: [...new Set(named.flatMap(({ p }) => strs(p["streets"])))].map(nameHtml).join(", "), d }));
  say(plain, (d) => fillHtml(l.priority, { d }));
  say(heavy, (d) => fillHtml(l.heavyTransport, { d }));
  const notes: OwnNote[] = [];
  let binding = "";
  const de = BLOCKS_COPY.de.place.lorry;
  const own = (html: string, german: string): void => void notes.push({ html, german });
  const long = objs(lorry["longLorryRoads"]);
  if (long.length > 0) {
    const listed = long.map((x) => {
      const m = num(x["nearestM"]);
      const year = x["sourceFamily"] === HH_LONG ? ` (${esc(l.hamburg2015)})` : "";
      const way = m === null ? "" : ` ${esc(distanceText(lang, m))}`;
      return nameHtml(str(x["road"]) ?? "") + year + way;
    });
    items.push(`<li>${fillHtml(l.long, { roads: listed.join(", ") })}</li>`);
    binding = `<p class="pcard__note">${names(l.binding)}</p>`;
    // BASt's notice whenever a BASt row is shown
    if (long.some((x) => typeof x["sourceFamily"] === "string" && x["sourceFamily"].includes("bast"))) own(names(l.notice), de.notice);
    for (const f of strs(lorry["longCreditedFamilies"])) foot.add(f);
  }
  // VMZ Bremen's condition whenever a Bremen block is on the card (#641)
  const hb = networks.find((g) => g["network"] === "hb");
  if (hb !== undefined) own(names(bremenCondition(lang, hb)), bremenCondition("de", hb));
  // a ban whose scope is not stated is information, not legal advice (#586)
  if (banNote) own(esc(l.banNote), de.banNote);
  if (heavy.length > 0) own(names(l.heavyTransportNote), de.heavyTransportNote);
  if (items.length === 0) return NONE;
  const offers = inBlockOffer ? "" : lorryOfferHtml(lang, dbs);
  return {
    html: `<div class="pcard__lorry"><p class="pcard__subhead">${esc(l.head)}</p>${pagedRows(lang, items, '<ul class="pcard__list">', PAGE_ROWS, "pcard-lorry-rest")}${binding}${ownNotesHtml(lang, notes)}${offers}</div>`,
    inBlock,
    inBlockCredits: blocks.map((b) => b.lines).join(""),
    foot: [...foot].filter((f) => !inBlock.has(f)),
    asked: [...asked].filter((f) => !inBlock.has(f) && !foot.has(f)),
  };
}
