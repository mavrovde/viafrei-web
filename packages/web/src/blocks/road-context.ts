/**
 * What the cities publish about the roads near a place, in its roads card (viafrei-web#307, `listRoadContext`): one list
 * per kind that has entries (detour routes, signed motorway detours, winter service, loading bays, entrances of
 * pedestrian zones, traffic lights, border crossings) and the public traffic cameras. The one place that reads this answer.
 *
 * A kind is shown only as what it is. A detour is a plan: a route published for works with its dates, or one signed for
 * the case of a closure; neither says that a road is closed, and the block says so. A loading bay is never "free" without
 * a published reading. A kind the answer does not name is not mentioned. One this page has no rule for is a source's own
 * (taxi ranks, say): it stands under the name and the count the API gives it, each entry by its name, with the
 * publisher's own words. Those are German, quoted and marked so on every other page. The page has its own word for some of these (`context.names`: the cycle
 * network), so that they are named in every language, the API's names being in seven; the rest of the rule is the same.
 */
import { esc } from "@viafrei/design";
import { numberFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, instant, type BlockRead } from "./common.js";
import { blockHtml, capital, credits, dayOf, failedBlock, headHtml, listDates, noteHtml, quoteHtml, radiusText, rowsHtml, statedDay, whereHtml, wordOf, type Obj } from "./context-block.js";
import { BLOCKS_COPY, fill, pluralWith, type Plural } from "./copy.js";
import { distanceText } from "./place-fuel.js";
import { pageWords, showsOriginal } from "../i18n/original.js";
import { translatedHtml, translationOf, translationsNote, type MessageTranslation } from "../shared/translation.js";
import { isObj, num, objOf, objs, str, strs } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";

const wordsOf = (lang: Lang) => BLOCKS_COPY[lang].place.city.context;
type Kind = keyof (typeof BLOCKS_COPY)["de"]["place"]["city"]["context"]["head"];
const figure = (lang: Lang, n: number): string => numberFormat(TAGS[lang], { maximumFractionDigits: 1 }).format(n);
const sentence = (lang: Lang, t: string): string => `${capital(lang, t)}.`;

const factsIn = (x: Obj): Obj => objOf(x["facts"]) ?? {};

/** A detour's days: both, or the last alone; a first day alone says nothing. */
function detourDays(lang: Lang, x: Obj): readonly string[] {
  const from = dayOf(lang, x["validFrom"]);
  const to = dayOf(lang, x["validTo"]);
  if (to === null) return [];
  return [from === null ? fill(wordsOf(lang).detour.until, { date: to }) : `${from} – ${to}`];
}

/** A detour's facts: for whom, how much longer, its limits, its days. */
function detourFacts(lang: Lang, x: Obj, facts: Obj): readonly string[] {
  const d = wordsOf(lang).detour;
  const positive = (k: string): number | null => {
    const n = num(facts[k]);
    return n !== null && n > 0 ? n : null;
  };
  const km = positive("extra_km");
  const said = ([["min", "extra_min", "min"], ["weight", "max_weight_t", "t"], ["height", "max_height_m", "m"]] as const).flatMap(([word, fact, hole]) => {
    const n = positive(fact);
    return n === null ? [] : [fill(d[word], { [hole]: figure(lang, n) })];
  });
  return [wordOf(d.for, str(x["variant"])) ?? d.for.other, ...(km === null ? [] : [fill(d.km, { km: distanceText(lang, km * 1000) })]), ...said, ...detourDays(lang, x)];
}

/** A pedestrian zone's entrance: its sign and the hours of deliveries. */
function entranceFacts(lang: Lang, x: Obj, facts: Obj): readonly string[] {
  const e = wordsOf(lang).entrance;
  const windows = strs((str(facts["loading_windows"]) ?? "").split(",").map((w) => w.trim().replace("-", "–")));
  const days = wordOf(e.days, str(facts["loading_days"])) ?? "";
  const loading = windows.length === 0 ? [] : [fill(e.loading, { days, windows: windows.join(e.and) }).replace(/\s+/gu, " ")];
  return [wordOf(e.sign, str(x["variant"])) ?? e.sign.sign_not_listed, ...loading];
}

/** The API's translation of an entry's words into the page's language, once it is made; null on the German page and without one. */
function translatedOf(lang: Lang, x: Obj): MessageTranslation | null {
  const own = str(x["detail"]);
  if (own === null) return null;
  const t = translationOf(x["detailTranslation"]);
  return pageWords(lang, own, t).by === "translation" ? t : null;
}

/** An entry's own words as the publisher states them, never read against the clock, and after them the API's translation where it gives one. */
function saidHtml(lang: Lang, label: string, x: Obj): string {
  const own = str(x["detail"]);
  if (own === null) return "";
  const t = translatedOf(lang, x);
  return quoteHtml(lang, label, own) + (t === null ? "" : `; ${translatedHtml(lang, esc(t.text ?? ""))}`);
}

/** What the shown translations of `rows` owe: ours, automatic, the German binding, the models' credit; "" with none. */
function translatedNote(lang: Lang, rows: readonly Obj[]): string {
  const note = translationsNote(lang, rows.map((x) => translatedOf(lang, x)));
  return note === null ? "" : `<p class="pcard__note">${note}</p>`;
}

/** A loading bay's length, that it is for vehicles without emissions, and what its sensor said and when, or that its reading is not published. */
function loadingFacts(lang: Lang, facts: Obj, now: Date): readonly string[] {
  const l = wordsOf(lang).loading;
  const m = num(facts["length_m"]);
  const bay = [...(m === null ? [] : [fill(l.length, { m: figure(lang, m) })]), ...(facts["emission_free_only"] === true ? [l.emissionFree] : [])];
  const state = wordOf(l.state, str(facts["sensor_state"]));
  const at = instant(facts["sensor_read_at"]);
  if (state !== null && at !== null) return [...bay, fill(l.sensorRead, { state, at: berlinWhen(lang, at, now) })];
  return facts["sensor"] === true ? [...bay, l.sensorUnpublished] : bay;
}

/** The words after an entry's name, by its kind; none for a kind whose name says it all. */
function factsOf(lang: Lang, kind: Kind, x: Obj, now: Date): readonly string[] {
  const w = wordsOf(lang);
  const facts = factsIn(x);
  const variant = str(x["variant"]);
  const some = (t: string | null): readonly string[] => (t === null ? [] : [t]);
  switch (kind) {
    case "detour": return detourFacts(lang, x, facts);
    case "pedestrian_zone_access": return entranceFacts(lang, x, facts);
    case "loading_zone": return loadingFacts(lang, facts, now);
    case "winter_service": return some(wordOf(w.winter, variant));
    case "traffic_signal": return variant === "acoustic" ? [w.acoustic] : [];
    case "border_crossing": return variant === "ferry" ? [w.ferry] : [];
    default: return [];
  }
}

/**
 * An entry's name without its own words at the end: a city that calls a loading bay by its kind and its rule, and gives
 * the rule as the detail too, would have it said twice.
 */
function ownName(x: Obj): string | null {
  const name = str(x["name"]);
  const said = str(x["detail"]);
  if (name === null || said === null || !name.endsWith(said)) return name;
  return str(name.slice(0, -said.length).replace(/[\s:,;–-]+$/u, "")) ?? name;
}

/** A road or route number, unless the name already carries it. */
const refBeside = (name: string | null, ref: string | null): string | null => (ref !== null && name?.includes(ref) === true ? null : ref);

/** How an entry is called: a loading bay by its street and its use, a border crossing with both its sides (or the one that is named), else the publisher's name. */
function titleHtml(lang: Lang, kind: Kind, x: Obj): string {
  const name = ownName(x);
  const ref = str(x["ref"]);
  if (kind === "loading_zone") {
    const use = wordsOf(lang).loading.use;
    return `${name === null ? "" : `${nameHtml(name)} · `}${esc(wordOf(use, str(x["variant"])) ?? use.other)}`;
  }
  const numbered = kind === "border_crossing" || kind === "motorway_detour" || name === null;
  const own = strs([numbered ? refBeside(name, ref) : null, name]).join(" ");
  const called = kind === "border_crossing" ? strs([own, farSide(factsIn(x))]).join(" – ") : own;
  return called === "" ? "" : nameHtml(called);
}

/** The far side of a border crossing with its country; "" where none is named. */
function farSide(facts: Obj): string {
  const far = str(facts["far_side"]);
  const country = str(facts["country"]);
  if (far === null) return "";
  return country === null ? far : `${far} (${country})`;
}

function itemRow(lang: Lang, kind: Kind, x: Obj, now: Date, dated: string): string {
  const title = titleHtml(lang, kind, x);
  const rule = kind === "loading_zone" ? saidHtml(lang, BLOCKS_COPY[lang].place.said.rule, x) : "";
  const said = kind === "pedestrian_zone_access" ? saidHtml(lang, BLOCKS_COPY[lang].place.said.publisher, x) : "";
  const facts = [rule, ...factsOf(lang, kind, x, now).map((f) => esc(f)), said].filter((f) => f !== "").join("; ");
  if (title === "") return `<li>${facts === "" ? esc(wordsOf(lang).head[kind]) : facts}${dated}${whereHtml(lang, x)}</li>`;
  return `<li>${title}${facts === "" ? "" : ` (${facts})`}${dated}${whereHtml(lang, x)}</li>`;
}

/** A list's head: how many there are and the circle they were counted in, in words; `bare` for an answer that does not state both. */
function headText(lang: Lang, near: Plural, bare: string, counted: Obj): string {
  const total = num(counted["total"]);
  const radiusM = num(counted["radiusM"]);
  return total === null || radiusM === null ? bare : pluralWith(lang, near, total, { n: figure(lang, total), d: radiusText(lang, radiusM) });
}

/** What binds, or what the list is not, under a kind's rows. */
function kindNotes(lang: Lang, kind: Kind, k: Obj): readonly string[] {
  const w = wordsOf(lang);
  const variants = objOf(k["variants"]) ?? {};
  switch (kind) {
    case "detour": return [w.planned];
    case "motorway_detour": return [w.standby, sentence(lang, w.motorwayDetour)];
    case "loading_zone": return [sentence(lang, w.loading.onSite)];
    case "pedestrian_zone_access": return [sentence(lang, w.entrance.onSite)];
    case "signal_installation": {
      const j = num(variants["junction"]);
      const c = num(variants["pedestrian_crossing"]);
      return j === null || c === null ? [] : [sentence(lang, fill(w.split, { j: figure(lang, j), c: figure(lang, c) }))];
    }
    default: return [];
  }
}

const familiesOf = (rows: readonly Obj[]): ReadonlySet<string> => new Set(rows.map((x) => String(x["sourceFamily"])));

/** An entry of a kind this page has no rule for: its name, with the number of sections it stands for, and the publisher's own words. */
function otherRow(lang: Lang, x: Obj, sections: number, dated: string): string {
  const name = str(x["name"]);
  const said = strs([name, refBeside(name, str(x["ref"]))]).join(" ");
  const own = str(x["detail"]);
  // a source's words that are only the date the list says are not said twice; another date is the source's own statement
  const day = statedDay(x);
  const dateAlone = day !== null && own === `Stand ${day.split("-").reverse().join(".")}`;
  const publisher = own !== null && showsOriginal(lang) ? esc(own) : saidHtml(lang, "", x);
  const times = sections > 1 ? ` (${figure(lang, sections)}×)` : "";
  const line = strs([said === "" ? "" : nameHtml(said) + times, dateAlone ? "" : publisher]).join(" · ") + dated + whereHtml(lang, x);
  // an entry that is not named starts with its date or its way, not with the dot before them
  return `<li>${line.replace(/^ · /u, "")}</li>`;
}

/**
 * The kinds published in sections of a named line: one route's sections near a place are one row, the nearest, which says
 * how many of the listed it stands for. A cycle path is none of them: its name is its type, so two of one name are two paths.
 */
const IN_SECTIONS: ReadonlySet<string> = new Set(["cycle_route"]);
type Counted = { readonly x: Obj; readonly n: number };
const wayOf = (x: Obj): number => num(x["distanceM"]) ?? Infinity;
const dayOrNone = (x: Obj): string => statedDay(x) ?? "";
/** Two sections as one row: the nearer, with the older of their publisher's dates, and none where one of them states none. */
function mergedSection(a: Obj, b: Obj): Obj {
  const near = wayOf(b) < wayOf(a) ? b : a;
  const older = dayOrNone(b) < dayOrNone(a) ? b : a;
  // the date with the read it is judged by
  return { ...near, providerUpdatedAt: older["providerUpdatedAt"], facts: older["facts"], lastReadAt: older["lastReadAt"], publishedSeenAt: older["publishedSeenAt"] };
}
const eachOnce = (rows: readonly Obj[]): readonly Counted[] => {
  const seen = new Map<string, Counted>();
  for (const x of rows) {
    const key = JSON.stringify([x["name"], x["ref"], x["detail"], x["sourceFamily"]]);
    const held = seen.get(key);
    seen.set(key, { x: held === undefined ? x : mergedSection(held.x, x), n: (held?.n ?? 0) + 1 });
  }
  return [...seen.values()];
};

/** A kind a source brings with it: the API's name for it (its language marked where it is not the page's), or the block's title where it has none. */
function otherKindHtml(lang: Lang, r: BlockRead, k: Obj, rows: readonly Obj[], now: Date): string {
  const w = wordsOf(lang);
  const kind = str(k["kind"]);
  const id = `pcard-context-${(kind ?? "other").replace(/[^a-z0-9_-]/giu, "-")}`;
  const word = wordOf(w.names, kind);
  const name = word ?? str(k["name"]);
  const of = word === null ? str(k["nameLanguage"]) : lang;
  const called = name === null ? esc(w.title) : `<span${of === null || of === lang ? "" : ` lang="${esc(of)}"`}>${esc(capital(lang, name))}</span>`;
  const total = num(k["total"]);
  const radiusM = num(k["radiusM"]);
  const text = total === null || radiusM === null ? called : esc(fill(w.otherKind, { kind: "\u0000", n: figure(lang, total), d: radiusText(lang, radiusM) })).replace("\u0000", () => called);
  const shown = kind !== null && IN_SECTIONS.has(kind) ? eachOnce(rows) : rows.map((x) => ({ x, n: 1 }));
  const dates = listDates(lang, rows);
  const body = `<p class="pcard__subhead" id="${esc(id)}">${text}</p>` + rowsHtml(lang, shown.map(({ x, n }) => otherRow(lang, x, n, dates.row(x))), id) + translatedNote(lang, rows) + dates.line;
  return blockHtml(lang, r, now, body, familiesOf(rows));
}

function kindHtml(lang: Lang, r: BlockRead, k: Obj, now: Date): string {
  const head = wordsOf(lang).head;
  const kind = str(k["kind"]);
  const title = wordOf(head, kind);
  const rows = objs(k["items"]).filter((x) => credits(r, x["sourceFamily"]));
  if (rows.length === 0) return "";
  if (title === null) return otherKindHtml(lang, r, k, rows, now);
  const own = kind as Kind;
  const id = `pcard-context-${own}`;
  const translated = own === "loading_zone" || own === "pedestrian_zone_access" ? translatedNote(lang, rows) : "";
  const dates = listDates(lang, rows);
  const body = headHtml(id, headText(lang, wordsOf(lang).near[own], title, k)) + rowsHtml(lang, rows.map((x) => itemRow(lang, own, x, now, dates.row(x))), id) + translated + kindNotes(lang, own, k).map(noteHtml).join("") + dates.line;
  return blockHtml(lang, r, now, body, familiesOf(rows));
}

/** Where a public camera stands; we hold no picture of it, and the block says so. */
function camerasHtml(lang: Lang, r: BlockRead, cameras: Obj, now: Date): string {
  const rows = objs(cameras["items"]).filter((x) => credits(r, x["sourceFamily"]));
  if (rows.length === 0) return "";
  const id = "pcard-context-cameras";
  const dates = listDates(lang, rows);
  const items = rows.map((x) => `<li>${nameHtml(str(x["label"]) ?? str(x["id"]) ?? "")}${dates.row(x)}${whereHtml(lang, x)}</li>`);
  const body = headHtml(id, headText(lang, wordsOf(lang).near.cameras, wordsOf(lang).cameras, cameras)) + rowsHtml(lang, items, id) + noteHtml(wordsOf(lang).noPicture) + dates.line;
  return blockHtml(lang, r, now, body, familiesOf(rows));
}

/** The blocks after the roads card's own rows, a kind each; "" while the API does not offer them, and where nothing is near. */
export function roadContextHtml(lang: Lang, r: BlockRead | null | undefined, now: Date): string {
  if (r === undefined) return "";
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["kinds"])) return failedBlock(lang, "pcard-context", wordsOf(lang).title);
  const cameras = objOf(r.data["cameras"]) ?? {};
  return objs(r.data["kinds"]).map((k) => kindHtml(lang, r, k, now)).join("") + camerasHtml(lang, r, cameras, now);
}
