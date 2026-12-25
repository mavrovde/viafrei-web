/**
 * The motorway page's cards from what lies along the road (`listMotorwayAlong`, one read for all six parts): the police
 * and Land messages (`mwk-messages`), the bridge states (`mwk-bridges`), the signed detours (`mwk-detours`), the border
 * crossings (`mwk-borders`), the lorry networks (`mwk-lorry`) and the traffic cameras (`mwk-cameras`), in today's
 * page's words and order; and an exit page's two directions (`#exit-ways`, `getMotorwayExit`), which take the road's
 * first items' place in the first block, as today's exit page writes them.
 *
 * A part the answer could not give (`unavailable`, `timeout`) says so in its card where today's page does (messages,
 * lorry); a part withheld from the key, or absent, has no card; nothing is guessed. A publisher's German words stay on
 * the German page; a translated page says what kind of row it is and where the wording is, and a message's detail in the
 * page's language once the API's translation is made (`detailTranslation`, viafrei-api#105 A1), "Text only in German ·
 * translation pending" while it is made, linked to the same row on the German page.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { pathFor } from "../site/pages.js";
import type { BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { footnoteHtml, messageTextHtml, type MessageTranslation, phaseOf, type Situation, sourceNames, translatedNoteHtml, weekdayWhen, whenText, whereHtml } from "./entry.js";
import { motorwayPath } from "../site/motorways.js";
import { mapPart } from "./map-app.js";
import { cardHtml, freshHtml, listHtml } from "./motorway-card.js";
import { junctionAnchor } from "./motorway-first.js";
import { creditsFor, listMore } from "./motorway-layers.js";
import { distanceText } from "./place-fuel.js";
import { numberFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import { junctionNameHtml } from "./junction-name.js";
import { showsOriginal } from "../i18n/original.js";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): readonly Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** A row's text or number, or the word the card says where the answer leaves it out. */
const strOr = (v: unknown, fallback: string): string => str(v) ?? fallback;
const numOr = (v: unknown, fallback: number): number => num(v) ?? fallback;
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;

/** A template with HTML slots: the template escaped, the slots put in as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>, vars: Readonly<Record<string, string | number>> = {}): string {
  const keys = Object.keys(slots);
  let out: string = esc(fill(template, { ...vars, ...Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`])) }));
  Object.values(slots).forEach((v, i) => {
    out = out.replace(`\u0000${String(i)}\u0000`, () => v);
  });
  return out;
}

/** The events each direction of an exit lists (today's `EXIT_WAYS_LIST_MAX`); the rest link to "reported now". */
export const EXIT_WAYS_LIST_MAX = 3;

/** The camera list the API has held so far: while it names no source on a camera, a credited one is this list. */
const FIRST_CAMERA_LIST = "hh_verkehrskameras";
/**
 * The sources of the cameras listed: those the rows name; where none does, the first camera list when the answer
 * credits it, else every line of the answer that no other part of it names (one line too many rather than cameras
 * without their credit).
 */
function cameraFamilies(r: BlockRead, items: readonly Record<string, unknown>[]): ReadonlySet<string> {
  const named = items.flatMap((x) => str(x["sourceFamily"]) ?? []);
  if (named.length > 0) return new Set(named);
  const all = r.meta.attribution.map((a) => a.family);
  if (all.includes(FIRST_CAMERA_LIST)) return new Set([FIRST_CAMERA_LIST]);
  const elsewhere = JSON.stringify(r.data);
  return new Set(all.filter((f) => !elsewhere.includes(`"${f}"`)));
}

/** A junction as the along answer places a row at it. */
type AlongJunction = { readonly id: string; readonly name: string; readonly number: string | null; readonly state: string | null };
const junctionOf = (v: unknown): AlongJunction | null => {
  if (!isObj(v)) return null;
  const id = str(v["id"]);
  const name = str(v["name"]);
  return id === null || name === null ? null : { id, name, number: str(v["number"]), state: str(v["state"]) };
};
const pointOf = (v: unknown): { readonly lat: number; readonly lon: number } | null => {
  if (!isObj(v)) return null;
  const lat = num(v["lat"]);
  const lon = num(v["lon"]);
  return lat === null || lon === null ? null : { lat, lon };
};
const mapOf = (lang: Lang, v: unknown): string => {
  const p = pointOf(v);
  return p === null ? "" : mapPart(lang, p.lat, p.lon);
};

/** A junction named as today's rows name it, linked to its row in the route ("Sausneskamp (1)"). */
function junctionLinkHtml(lang: Lang, j: AlongJunction): string {
  const no = j.number === null ? "" : ` (${nameHtml(j.number)})`;
  return `<a class="mw-in" href="#${esc(junctionAnchor(j))}">${junctionNameHtml(lang, j.name)}${no}</a>`;
}

/** The where line of a row placed between two junctions (or at one), with its Land, as the page's entries write it. */
function placedWhere(lang: Lang, a: AlongJunction, b: AlongJunction | null): string {
  const s: Situation = {
    id: "",
    kind: "other",
    direction: "unknown",
    directionText: null,
    location: null,
    validity: { from: "", until: null },
    lanes: null,
    delayMin: null,
    headline: "",
    description: null,
    textLanguage: "de",
    blocked: false,
    closureScope: null,
    position: { junctionFrom: a.name, junctionTo: b?.name ?? null, junctionFromNumber: a.number, junctionToNumber: b?.number ?? null },
    sourceFamily: "",
    state: a.state,
  };
  // the names asked are the two junctions' own: the start's, else the end's (asked only when the row names one)
  return whereHtml(lang, s, (n) => `#${junctionAnchor(n === a.name ? a : b!)}`);
}

/** The part of the answer, or null when the answer has none (not asked, or no answer at all). */
function partOf(r: BlockRead | null, key: string): Record<string, unknown> | null {
  if (r === null || !isObj(r.data)) return null;
  const p = r.data[key];
  return isObj(p) ? p : null;
}
const failed = (p: Record<string, unknown>): boolean => p["outcome"] === "unavailable" || p["outcome"] === "timeout";
const withheld = (p: Record<string, unknown>): boolean => p["outcome"] === "withheld";

const familiesOf = (rows: readonly Record<string, unknown>[], keys: readonly string[] = ["sourceFamily"]): Set<string> =>
  new Set(rows.flatMap((x) => keys.flatMap((k) => (Array.isArray(x[k]) ? (x[k] as unknown[]) : [x[k]]))).filter((f): f is string => typeof f === "string"));

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

/** "Aktuelle Polizei- und Landesmeldungen lesen wir hier für: …": the Länder whose police the page reads fresh, and those it does not. */
export function coverageHtml(lang: Lang, sight: readonly Record<string, unknown>[]): string {
  const c = BLOCKS_COPY[lang].mw.messages;
  const lands = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  const name = (l: unknown): string | null => (typeof l === "string" ? (lands[l] ?? null) : null);
  const held = sight.filter((x) => x["sight"] === "fresh").map((x) => name(x["land"])).filter((x): x is string => x !== null);
  const missing = sight.filter((x) => x["sight"] !== "fresh").map((x) => name(x["land"])).filter((x): x is string => x !== null);
  if (held.length === 0) return `<p class="motorway__note">${esc(c.coverageNone)}</p>`;
  return `<p class="motorway__note">${esc(fill(c.coverage, { held: held.join(", ") }))}${missing.length === 0 ? "" : ` ${esc(fill(c.coverageMissing, { missing: missing.join(", ") }))}`}</p>`;
}

/** The API's translation of a message's detail (`MessageTranslation`), or null when the answer carries none. */
export function detailTranslationOf(m: Record<string, unknown>): MessageTranslation | null {
  const t = m["detailTranslation"];
  if (!isObj(t) || (t["state"] !== "done" && t["state"] !== "pending" && t["state"] !== "none")) return null;
  return { state: t["state"], language: strOr(t["language"], ""), machine: t["machine"] === true, text: typeof t["text"] === "string" ? t["text"] : null };
}

/**
 * A message's detail on a page in another language than German (viafrei-api#105 A1): the API's translation, marked
 * automatic and linked to the row's German original, or, while it is made, the German-only line marked pending
 * (`messageTextHtml`, the place cards' own). Empty on the German page, for a message with no detail, and when the API
 * translates nothing here (no translation, or none): the row then reads as it did before the translation.
 */
export function messageDetailHtml(lang: Lang, road: string, m: Record<string, unknown>, k: number): { readonly line: string; readonly fold: string } {
  const tr = detailTranslationOf(m);
  if (showsOriginal(lang) || tr === null || tr.state === "none") return { line: "", fold: "" };
  // a message with no detail (absent, or white space alone) has no line: `messageTextHtml` says null
  const detail = typeof m["detail"] === "string" ? m["detail"] : null;
  const said = messageTextHtml(lang, { description: detail, descriptionTranslation: tr, road, kind: strOr(m["kind"], "other") as Situation["kind"] }, `${motorwayPath("de", road)}#mw-m${String(k)}`);
  return said === null ? { line: "", fold: "" } : { line: `<span class="pcard__sub">${said.line}</span>`, fold: said.fold };
}

/** One message: what, where (its junction linked to the route), when, the delay and the folded copies, the German wording on the German page (on another page its translated detail), and who else told it. */
function messageRow(lang: Lang, road: string, r: BlockRead, m: Record<string, unknown>, k: number, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.messages;
  const kinds = c.kinds as Readonly<Record<string, string>>;
  const kind = `<strong>${esc(kinds[strOr(m["kind"], "other")] ?? c.kinds.other)}</strong>`;
  const j = junctionOf(m["junction"]);
  const where = j === null ? "" : placedWhere(lang, j, j);
  const delayS = num(m["delaySeconds"]);
  const delay = delayS !== null && delayS >= 60 ? esc(fill(c.delay, { m: Math.round(delayS / 60) })) : "";
  const both = m["bothDirections"] === true ? esc(c.both) : "";
  const copies = numOr(m["copies"], 1);
  const fold = copies > 1 ? `<span class="motorway__fold">${esc(plural(lang, c.fold, copies))}</span>` : "";
  const facts = [kind, delay, both, fold].filter((x) => x !== "").join(" · ");
  const words = [...new Set([m["title"], m["place"], m["detail"]].map(str).filter((x): x is string => x !== null).map((x) => x.trim()))].join(" — ");
  const author = str(m["authorFamily"]) ?? strOr(m["sourceFamily"], "");
  const authorName = sourceNames(r.meta.attribution, author)[0] ?? author;
  const translated = messageDetailHtml(lang, road, m, k);
  const wording = showsOriginal(lang) && words !== "" ? `<span class="pcard__sub">${fillHtml(c.wording, { source: nameHtml(authorName) })} <q lang="de">${esc(words)}</q></span>` : translated.line;
  const credited = Array.isArray(m["creditedFamilies"]) ? (m["creditedFamilies"] as unknown[]).filter((x): x is string => typeof x === "string") : [];
  // a family the answer credits no line to is named by its family, as today's `sourceTitle` falls back to the id
  const others = [...new Set(credited.filter((f) => f !== author && f !== m["sourceFamily"] && f !== "bast_lcl").flatMap((f) => { const t = sourceNames(r.meta.attribution, f); return t.length === 0 ? [f] : t; }))];
  const also = others.length === 0 ? "" : `<span class="pcard__sub">${fillHtml(c.alsoBy, { list: others.map(nameHtml).join(", ") })}</span>`;
  const since = str(m["since"]);
  // the words of one phase of the works stand with that phase's time, then the whole works' as such
  const phased = phaseOf(m) !== null;
  const time = phased ? whenText(lang, { validity: { from: since ?? "", until: str(m["until"]) }, wordsPhase: m["wordsPhase"] as Situation["wordsPhase"] ?? null }, now) : since === null ? "" : weekdayWhen(lang, new Date(since), now);
  const when = time === "" ? "" : `<span class="entry__l entry__when">${esc(time)}</span>`;
  const map = mapOf(lang, m["location"]).replace(/^ · /u, "");
  return (
    `<li id="mw-m${String(k)}"><div class="entry">` +
    (where === "" ? "" : `<span class="entry__l entry__where">${where}</span>`) +
    when +
    `<span class="entry__l entry__what">${facts}</span>` +
    // its map links on the source line, as every entry carries them (production's `entryHtml`, #1061)
    (map === "" ? "" : `<span class="entry__l entry__src">${map}</span>`) +
    wording +
    also +
    translated.fold +
    `</div></li>`
  );
}

/** The police and Land messages' card: every row (the card pager folding the rest), the notes and the Länder read, or why there is none. */
export function messagesCard(lang: Lang, road: string, r: BlockRead | null, now: Date): string {
  const p = partOf(r, "messages");
  if (r === null || p === null || withheld(p)) return "";
  const c = BLOCKS_COPY[lang].mw;
  const m = c.messages;
  const title = c.cards.kind.messages;
  const sight = arr(p["policeSight"]);
  if (failed(p)) return cardHtml(lang, "messages", title, null, freshHtml(lang, r, now), `<p class="motorway__error">${esc(m.error)}</p>${coverageHtml(lang, sight)}`);
  const items = arr(p["items"]);
  // every message is listed, the card pager folding the rows past its first (prod 2026-12-15: a card listed 40 and
  // only counted the rest)
  const listed = items;
  const german = !showsOriginal(lang) && listed.length > 0 ? `<p class="motorway__note">${esc(m.wordingGerman)}</p>` : "";
  const toldN = numOr(p["toldByLand"], 0);
  const told = toldN > 0 ? `<p class="motorway__note">${esc(fill(m.toldByLand, { n: toldN }))}</p>` : "";
  const cut = p["truncated"] === true ? `<p class="motorway__note">${esc(m.truncated)}</p>` : "";
  const body = listed.length === 0 ? `<p class="pcard__note">${esc(fill(m.none, { road }))}</p>` : `<ul class="pcard__list motorway__list">${listed.map((x, k) => messageRow(lang, road, r, x, k, now)).join("")}</ul>`;
  const credits = creditsFor(lang, r, familiesOf(listed, ["sourceFamily", "creditedFamilies"]));
  // the translation's note under the list when a row shows one (ours, automatic, the German binding, the models' credit)
  const note = translatedNoteHtml(lang, listed.map((x) => ({ descriptionTranslation: str(x["detail"]) === null ? null : detailTranslationOf(x) })));
  const translatedNote = note === null ? "" : `<p class="motorway__note">${note}</p>`;
  return cardHtml(lang, "messages", title, items.length, freshHtml(lang, r, now), body + german + translatedNote + told + cut + coverageHtml(lang, sight) + credits);
}

// ---------------------------------------------------------------------------
// Bridges
// ---------------------------------------------------------------------------

/** The bridge states: each bridge, closed or restricted, the Landesbetrieb's words on the German page; the coverage note always. */
export function bridgesCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const p = partOf(r, "bridges");
  if (r === null || p === null || withheld(p) || failed(p)) return "";
  const c = BLOCKS_COPY[lang].mw;
  const b = c.bridges;
  const items = arr(p["items"]);
  const rows = items.map((x, k) => {
    // a bridge its publisher names nothing for (API 2.22, `nameBy`): the page's own word, never marked as a name
    const own = BLOCKS_COPY[lang].mw.roadWeather.segment.bridge;
    const named = x["nameBy"] === "viafrei" ? esc(own.charAt(0).toLocaleUpperCase(TAGS[lang]) + own.slice(1)) : nameHtml(strOr(x["name"], ""));
    const state = `<strong>${esc(x["state"] === "closed" ? b.closed : b.restricted)}</strong>`;
    const text = str(x["text"]);
    const words = showsOriginal(lang) && text !== null ? ` · ${fillHtml(b.state, { state: `<q lang="de">${esc(text)}</q>` })}` : "";
    return `<li id="mw-b${String(k)}">${named} · ${state}${words}${mapOf(lang, x["location"])}</li>`;
  });
  const note = `<p class="motorway__note">${esc(b.coverage)}</p>`;
  return cardHtml(lang, "bridges", c.cards.kind.bridges, rows.length, freshHtml(lang, r, now), (rows.length === 0 ? "" : listHtml(rows)) + note + (rows.length === 0 ? "" : creditsFor(lang, r, familiesOf(items))));
}

// ---------------------------------------------------------------------------
// Detours
// ---------------------------------------------------------------------------

/** The operator's switched strategies as the detours card holds them: how many, and their lists, each with its source's own time and credit. */
export type SwitchedBlock = { readonly n: number; readonly html: string };

/** One standing detour's end, linked to its junction's route row when the answer places it there. */
function standingEnd(no: unknown, name: unknown, j: AlongJunction | null): string {
  const label = [str(no), str(name)].filter((x): x is string => x !== null).join(" ");
  if (label === "") return "";
  return j === null ? nameHtml(label) : `<a class="mw-in" href="#${esc(junctionAnchor(j))}">${nameHtml(label)}</a>`;
}

/** A detour the Land messages sign: its way, for whom, and the message's own words on the German page. */
function signedDetourHtml(lang: Lang, x: Record<string, unknown>): string {
  const d = BLOCKS_COPY[lang].mw.detours;
  const via = str(x["via"]);
  const said = [str(x["title"]), str(x["place"])].filter((s): s is string => s !== null).join(" — ");
  const viaHtml = via === null ? "" : ` · ${fillHtml(d.via, { via: nameHtml(via) })}`;
  const vehicles = x["vehiclesOnly"] === true ? ` · ${esc(d.vehicles)}` : "";
  const words = showsOriginal(lang) && said !== "" ? ` · <q lang="de">${esc(said)}</q>` : "";
  return `<li><strong>${esc(d.signed)}</strong>${viaHtml}${vehicles}${words}${mapOf(lang, x["location"])}</li>`;
}

/** A standing detour (Baden-Württemberg's): its U number, the junctions it lies between and its direction. */
function standingDetourHtml(lang: Lang, x: Record<string, unknown>): string {
  const d = BLOCKS_COPY[lang].mw.detours;
  const a = standingEnd(x["fromNumber"], x["from"], junctionOf(x["fromJunction"]));
  const b = standingEnd(x["toNumber"], x["to"], junctionOf(x["toJunction"]));
  const between = a !== "" && b !== "" ? ` · ${fillHtml(d.between, { a, b })}` : "";
  const dir = str(x["direction"]);
  const dirHtml = dir === null ? "" : ` · ${nameHtml(dir)}`;
  return `<li><strong>${fillHtml(d.bw, { u: nameHtml(strOr(x["uNumber"], "")) })}</strong>${between}${dirHtml}</li>`;
}

/** Hamburg's motorway detours nearby under their own head; "" for none. */
function nearDetoursHtml(lang: Lang, near: readonly Record<string, unknown>[]): string {
  if (near.length === 0) return "";
  const d = BLOCKS_COPY[lang].mw.detours;
  const rows = near.map((x) => {
    const street = str(x["detail"]);
    const nearest = street === null ? "" : `${fillHtml(d.nearest, { street: nameHtml(street) })}; `;
    return `<li>${nameHtml(strOr(x["name"], ""))} (${nearest}${esc(distanceText(lang, numOr(x["distanceM"], 0)))})${mapOf(lang, x["location"])}</li>`;
  });
  return `<div><p class="pcard__subhead">${esc(d.hhHead)}</p><ul class="pcard__list">${rows.join("")}</ul></div>`;
}

/**
 * The signed detours: the Land messages' detours (North Rhine-Westphalia's), the standing ones of Baden-Württemberg
 * (every one) and Hamburg's motorway detours nearby; the signage note before, the coverage
 * note after. The card stands whenever the part answers, as today's does. `switched`: the operator's strategies in force
 * (`motorway-strategies.ts`), under the signed detours and counted with them; they stand also when the part does not answer.
 */
export function detoursCard(lang: Lang, r: BlockRead | null, now: Date, switched: SwitchedBlock | null = null): string {
  const p = partOf(r, "detours");
  if (r === null || p === null || withheld(p) || failed(p)) return switched === null ? "" : cardHtml(lang, "detours", BLOCKS_COPY[lang].mw.cards.kind.detours, switched.n, "", switched.html);
  const c = BLOCKS_COPY[lang].mw;
  const d = c.detours;
  const messages = partOf(r, "messages");
  const signed = messages === null ? [] : arr(messages["detours"]);
  // every standing detour is listed (prod 2026-12-15: the card stopped at 8 and only counted the rest)
  const standing = arr(p["standing"]);
  const near = arr(p["items"]);
  const rows = [...signed.map((x) => signedDetourHtml(lang, x)), ...standing.map((x) => standingDetourHtml(lang, x))];
  const n = rows.length + near.length;
  const credits = n === 0 ? "" : creditsFor(lang, r, familiesOf([...signed, ...standing, ...near]));
  return cardHtml(
    lang,
    "detours",
    c.cards.kind.detours,
    n + (switched?.n ?? 0),
    freshHtml(lang, r, now),
    (n === 0 ? "" : `<p class="motorway__note">${esc(d.signage)}</p>`) + (rows.length === 0 ? "" : listHtml(rows)) + nearDetoursHtml(lang, near) + `<p class="motorway__note">${esc(d.coverage)}</p>` + credits + (switched?.html ?? ""),
  );
}

// ---------------------------------------------------------------------------
// Border crossings
// ---------------------------------------------------------------------------

/** The border crossings near the road; the card stands when one is listed or the road runs through a border Land, as today's. */
export function bordersCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const p = partOf(r, "borders");
  if (r === null || p === null || withheld(p) || failed(p)) return "";
  const items = arr(p["items"]);
  if (items.length === 0 && p["borderLand"] !== true) return "";
  const c = BLOCKS_COPY[lang].mw;
  const rows = items.map((x) => {
    const ferry = x["variant"] === "ferry" ? ` (${esc(c.borders.ferry)})` : "";
    return `<li>${nameHtml(strOr(x["name"], ""))}${ferry} · ${esc(distanceText(lang, numOr(x["distanceM"], 0)))}${mapOf(lang, x["location"])}</li>`;
  });
  const note = `<p class="motorway__note">${esc(c.borders.coverage)}</p>`;
  return cardHtml(lang, "borders", c.cards.kind.borders, rows.length, freshHtml(lang, r, now), (rows.length === 0 ? "" : listHtml(rows)) + note + (rows.length === 0 ? "" : creditsFor(lang, r, familiesOf(items))));
}

// ---------------------------------------------------------------------------
// Lorry networks
// ---------------------------------------------------------------------------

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
  const unit = str(x["unit"]);
  const sign = str(x["sign"]);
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

/** One lorry row as today's entry writes it: where (its junctions), what (and its street), when (as published), who. */
function lorryRowHtml(lang: Lang, where: string, what: string, hours: string, publisher: string, at: unknown): string {
  const line = (cls: string, html: string): string => (html === "" ? "" : `<span class="entry__l ${cls}">${html}</span>`);
  const src = esc(fill(BLOCKS_COPY[lang].entries.sources, { list: publisher }));
  return `<li><div class="entry">${line("entry__where", where)}${line("entry__when", esc(hours))}${line("entry__what", what)}${line("entry__src", `${src}${mapOf(lang, at)}`)}</div></li>`;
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

/**
 * The lorry networks' card: per publisher its restrictions by kind, its priority sections and what the list leaves
 * out; then the restrictions and priority stretches in the road's order (by their first junction's place in the route),
 * the unplaced ones counted; the note, the credits and the ODbL offer. No card when no network holds a row here.
 */
export function lorryCard(lang: Lang, r: BlockRead | null, order: ReadonlyMap<string, number>, now: Date): string {
  const p = partOf(r, "lorryNetwork");
  if (r === null || p === null || withheld(p)) return "";
  const c = BLOCKS_COPY[lang].mw;
  const l = c.lorry;
  if (failed(p)) return cardHtml(lang, "lorry", c.cards.kind.lorry, null, freshHtml(lang, r, now), `<p class="motorway__error">${esc(l.error)}</p>`);
  const blocks = arr(p["blocks"]);
  if (blocks.length === 0) return "";
  const n = (x: number): string => numberFormat(TAGS[lang]).format(x);
  const counts = blocks.map((b) => {
    const who = nameHtml(strOr(b["publisher"], ""));
    const out: string[] = [];
    const restrictions = numOr(b["restrictions"], 0);
    const kinds = arr(b["kinds"]).map((k) => `${esc(l.kind[lorryKindOf(strOr(k["kind"], "other"))])} ${esc(n(numOr(k["count"], 0)))}`).join(", ");
    if (restrictions > 0) out.push(`<li>${fillHtml(l.restrictions, { who, n: esc(n(restrictions)), kinds })}</li>`);
    const segments = numOr(b["prioritySegments"], 0);
    if (segments > 0) out.push(`<li>${fillHtml(l.priority, { who, n: esc(n(segments)), routes: esc(n(numOr(b["priorityRoutes"], 0))) })}</li>`);
    const items = numOr(b["itemsLeftOut"], 0);
    const sections = numOr(b["sectionsLeftOut"], 0);
    const rest = [...(items > 0 ? [fill(l.cutItems, { n: n(items) })] : []), ...(sections > 0 ? [fill(l.cutSections, { n: n(sections) })] : [])];
    if (rest.length > 0) out.push(`<li>${fillHtml(l.cut, { who, rest: esc(rest.join(", ")) })}</li>`);
    return out.join("");
  });
  const rows: { readonly html: string; readonly at: number }[] = [];
  let unplaced = 0;
  for (const b of blocks) {
    const publisher = strOr(b["publisher"], "");
    unplaced += numOr(b["unplaced"], 0);
    // a row's own start junction and its place in the route's order; null when the route does not hold it
    const placed = (v: unknown): { readonly a: AlongJunction; readonly at: number } | null => {
      const a = junctionOf(v);
      const at = a === null ? undefined : order.get(a.id);
      return a === null || at === undefined ? null : { a, at };
    };
    for (const x of arr(b["items"])) {
      const p = placed(x["junctionFrom"]);
      if (p === null) {
        unplaced += 1;
        continue;
      }
      const street = [str(x["street"]), str(x["municipality"])].filter((s): s is string => s !== null).join(", ");
      const what = street === "" ? lorryWhatHtml(lang, x) : `${lorryWhatHtml(lang, x)} — ${nameHtml(street)}`;
      const hours = [showsOriginal(lang) ? str(x["days"]) : null, str(x["times"])].filter((s): s is string => s !== null).join(" ");
      rows.push({ at: p.at, html: lorryRowHtml(lang, placedWhere(lang, p.a, junctionOf(x["junctionTo"])), what, hours, publisher, x["location"]) });
    }
    for (const x of arr(b["stretches"])) {
      const p = placed(x["junctionFrom"]);
      if (p === null) {
        unplaced += 1;
        continue;
      }
      rows.push({ at: p.at, html: lorryRowHtml(lang, placedWhere(lang, p.a, junctionOf(x["junctionTo"])), esc(l.priorityPlain), "", publisher, x["location"]) });
    }
  }
  const sorted = [...rows].sort((a, b) => a.at - b.at).map((x) => x.html);
  const dbs = [...new Set(blocks.flatMap((b) => (Array.isArray(b["odblDatabases"]) ? (b["odblDatabases"] as unknown[]) : [])).filter((s): s is string => typeof s === "string"))];
  const credits = creditsFor(lang, r, familiesOf(blocks, ["creditedFamilies"]));
  return cardHtml(
    lang,
    "lorry",
    c.cards.kind.lorry,
    null,
    freshHtml(lang, r, now),
    `<p>${esc(l.lead)}</p><ul class="motorway__list">${counts.join("")}</ul>` + (sorted.length === 0 ? "" : listMore(lang, sorted)),
    { foot: `${footnoteHtml(lang, unplaced)}<footer class="motorway__foot"><p class="motorway__note">${esc(l.note)}</p>${credits}${lorryOfferHtml(lang, dbs)}</footer>` },
  );
}

// ---------------------------------------------------------------------------
// Traffic cameras
// ---------------------------------------------------------------------------

/** Hamburg's traffic cameras near the road: the location at its junction and its map link, the portal to view them on and the publisher's caveat — never an image. */
export function camerasCard(lang: Lang, r: BlockRead | null, now: Date): string {
  const p = partOf(r, "webcams");
  if (r === null || p === null || withheld(p) || failed(p)) return "";
  const items = arr(p["items"]);
  if (items.length === 0) return "";
  const c = BLOCKS_COPY[lang].mw;
  const rows = items.map((x, k) => {
    const j = junctionOf(x["junction"]);
    const at = j === null ? esc(c.parking.along) : fillHtml(c.parking.at, { junction: junctionLinkHtml(lang, j) });
    return `<li id="mw-cam${String(k)}">${nameHtml(strOr(x["label"], ""))} · ${at}${mapOf(lang, x["location"])}</li>`;
  });
  const viewOn = str(p["viewOn"]);
  // the portal's and the control centre's own names stay as their publisher writes them (#449): never translated
  const named = (t: string): string => (showsOriginal(lang) ? esc(t) : esc(t).replace(/Verkehrsportal Hamburg|Verkehrsleitzentrale/gu, (m) => `<span translate="no">${m}</span>`));
  const link = viewOn === null ? "" : `<a href="${esc(viewOn)}" rel="noopener noreferrer nofollow">${named(c.cameras.viewOn)}</a>. `;
  return cardHtml(lang, "cameras", c.cards.kind.cameras, rows.length, freshHtml(lang, r, now), listHtml(rows) + `<p class="motorway__note">${link}${named(c.cameras.caveat)}</p>` + creditsFor(lang, r, cameraFamilies(r, items)));
}

/** Every card the along answer gives, in today's order: messages, bridges, detours, borders, then the lorry networks; the cameras stand with the layers. */
export function alongCards(lang: Lang, road: string, r: BlockRead | null, order: ReadonlyMap<string, number>, now: Date, switched: SwitchedBlock | null = null): { readonly messages: readonly string[]; readonly lorry: string; readonly cameras: string } {
  return {
    messages: [messagesCard(lang, road, r, now), bridgesCard(lang, r, now), detoursCard(lang, r, now, switched), bordersCard(lang, r, now)],
    lorry: lorryCard(lang, r, order, now),
    cameras: camerasCard(lang, r, now),
  };
}

// ---------------------------------------------------------------------------
// An exit's two directions
// ---------------------------------------------------------------------------

/** Where a situation lies from the junction: "2 km after", "500 m before", or at it. */
function aheadText(lang: Lang, aheadM: number, distanceM: number): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  if (Math.abs(aheadM) < 1) return c.atJunction;
  return fill(aheadM > 0 ? c.after : c.before, { d: distanceText(lang, distanceM) });
}

function stopHtml(lang: Lang, next: Record<string, unknown> | null, withinM: number): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  if (next === null) return `<p class="exitways__next">${esc(fill(c.noStop, { d: distanceText(lang, withinM) }))}</p>`;
  const kind = next["kind"] === "charging" ? c.charging : next["kind"] === "parking" ? c.parking : c.service;
  const name = str(next["name"]);
  const ahead = numOr(next["aheadM"], 0);
  const where = ahead < 1 ? esc(c.atJunction) : esc(distanceText(lang, ahead));
  return `<p class="exitways__next"><strong>${esc(c.nextStop)}</strong>: ${esc(kind)}${name === null ? "" : ` · ${nameHtml(name)}`} · ${where}${mapOf(lang, next["at"])}</p>`;
}

function wayHtml(lang: Lang, w: Record<string, unknown>, live: string, aroundM: number, withinM: number): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  const words = BLOCKS_COPY[lang].mw.messages.kinds;
  const kinds = words as Readonly<Record<string, string>>;
  const sense = w["direction"] === "neg" ? "neg" : "pos";
  const to = isObj(w["towards"]) ? str(w["towards"]["name"]) : null;
  const head = to === null ? esc(sense === "pos" ? "→" : "←") : fillHtml(c.towards, { to: nameHtml(to) });
  const id = `exit-ways-${sense}`;
  const all = arr(w["situations"]);
  const listed = all.slice(0, EXIT_WAYS_LIST_MAX);
  const rest = all.length - listed.length;
  const events =
    live === "unread"
      ? ""
      : listed.length === 0
        ? `<p class="exitways__none">${esc(fill(c.nothing, { d: distanceText(lang, aroundM) }))}</p>`
        : `<ul class="exitways__list">${listed
            .map((s) => {
              const kind = strOr(s["kind"], "warning");
              const title = str(s["title"]);
              const line = `<strong>${esc(kinds[kind] ?? words.other)}</strong>${title === null ? "" : ` · ${esc(title)}`}`;
              return `<li class="exitways__item exitways__item--${esc(kind)}">${line}<br><span class="exitways__pos">${esc(aheadText(lang, numOr(s["aheadM"], 0), numOr(s["distanceM"], 0)))}</span></li>`;
            })
            .join("")}${rest > 0 ? `<li class="exitways__more"><a class="mw-in" href="#motorway-now-t">+${String(rest)}</a></li>` : ""}</ul>`;
  return `<div class="exitways__way exitways__way--${sense}" role="group" aria-labelledby="${id}"><h3 class="exitways__to" id="${id}">${head}</h3>${events}${stopHtml(lang, isObj(w["next"]) ? w["next"] : null, withinM)}</div>`;
}

/**
 * An exit page's two directions (today's `#exit-ways`): per carriageway, headed by where it runs, up to three events
 * within the answer's reach of the junction with where each lies, a link to the rest, and the next stop ahead; "the
 * traffic cannot be read" when the operator's lists were not read. Nothing when the read failed.
 */
export function exitWaysHtml(lang: Lang, r: BlockRead | null): string {
  if (r === null || !isObj(r.data)) return "";
  const d = r.data;
  const c = BLOCKS_COPY[lang].mw.exitWays;
  const ways = arr(d["ways"]);
  if (ways.length === 0) return "";
  const live = strOr(d["live"], "unread");
  const aroundM = numOr(d["aroundM"], 0);
  const withinM = numOr(d["nextWithinM"], 0);
  const unread = live === "unread" ? `<p class="exitways__unread">${esc(c.unread)}</p>` : "";
  return (
    `<section id="exit-ways" aria-labelledby="exit-ways-h"><h2 class="exitways__h" id="exit-ways-h">${esc(fill(c.head, { d: distanceText(lang, aroundM) }))}</h2>${unread}` +
    `<div class="exitways__cols">${ways.map((w) => wayHtml(lang, w, live, aroundM, withinM)).join("")}</div></section>`
  );
}
