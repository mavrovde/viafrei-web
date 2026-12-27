/**
 * Search on the API road page, as today's page has it (the main app's `motorway-search.ts` and `searchHtml`): the box
 * always, and for `?find=` the grouped results, read off the SAME rendered page, so a result can only point at a row the
 * page shows. What is searched: the junctions (name and number), the Länder, every card row of the grid and the rules.
 * No script: a GET form, so a search is an ordinary, shareable page, which the shell renders `noindex` and never keeps.
 */
import { esc, MAP_REL } from "@viafrei/design";
import { motorwayExitPath, motorwayPath } from "../site/motorways.js";
import { pathFor, type Lang } from "../site/pages.js";
import { berlinWhen, instant } from "./common.js";
import { BLOCKS_COPY, fill, plural, type Plural } from "./copy.js";
import { mapLink } from "./map-app.js";
import { CARD_KINDS } from "./motorway-card.js";
import { junctionAnchor, landAnchor, type RoadJunction } from "./motorway-first.js";
import { distanceText } from "./place-fuel.js";
import { INDEX_SEARCH_MAX } from "../lib/motorway.js";
import { num } from "../shared/json.js";
import { fillHtml, nameHtml } from "../shared/html.js";

/** The longest query read (the shell's `MOTORWAY_SEARCH_MAX`). */
export const MOTORWAY_SEARCH_MAX = 60;
/** How many suggestions a query that found nothing gets. */
const SUGGESTIONS_MAX = 5;
/** How many results one group lists (the rest are counted, never dropped silently). */
const SEARCH_GROUP_MAX = 12;
/** The longest text a result prints of its row. */
const RESULT_TEXT_MAX = 180;

/** The words of the signs and the LCL that mean one thing, folded: each alias → its one word. */
const ABBREVIATIONS: Readonly<Record<string, string>> = {
  as: "as", anschlussstelle: "as", ausfahrt: "as",
  ak: "ak", kreuz: "ak", kr: "ak", autobahnkreuz: "ak",
  ad: "ad", dreieck: "ad", dr: "ad", autobahndreieck: "ad",
  rastanlage: "rast", raststaette: "rast", rastst: "rast", rasthof: "rast", rastplatz: "rast", tr: "rast",
  tankstelle: "tank", tanken: "tank", str: "strasse",
};
const TYPE_WORDS: ReadonlySet<string> = new Set(["as", "ak", "ad"]);

/** German folding: lower case, ä/ö/ü/ß spelled out, every other accent dropped, anything else a space. */
export function foldSearch(s: string): string {
  return s
    .toLocaleLowerCase("de")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/gu, "")
    .replace(/[^a-z0-9]+/gu, " ");
}

const wordsOf = (s: string): readonly string[] =>
  foldSearch(s)
    .split(" ")
    .filter((w) => w !== "")
    .map((w) => ABBREVIATIONS[w] ?? w);

export type SearchQuery = { readonly raw: string; readonly words: readonly string[]; readonly number: string | null };

export function queryOf(raw: string): SearchQuery {
  const q = raw.slice(0, MOTORWAY_SEARCH_MAX).trim();
  const words = wordsOf(q);
  const named = words.filter((w) => !TYPE_WORDS.has(w));
  const number = /^\d{1,3}[a-z]?$/u.exec(named.join(" "))?.[0] ?? null;
  return { raw: q, words, number };
}

/** A group of results: the route's own groups, every card kind, the rules. */
type CardKind = (typeof CARD_KINDS)[number][0];
const KINDS: readonly CardKind[] = CARD_KINDS.map(([k]) => k);
type SearchGroup = "junctions" | "lands" | CardKind | "rules";

type SearchDoc = {
  readonly group: SearchGroup;
  readonly text: string;
  readonly no?: string | null;
  readonly junction?: RoadJunction;
  readonly anchor: string;
  readonly at: { readonly lat: number; readonly lon: number } | null;
  readonly stand: Date | null;
};

/** Whether the query asks one junction type (AS, AK, AD) and the junction's name is another. */
function otherType(words: readonly string[], tw: readonly string[]): boolean {
  const asked = words.find((w) => TYPE_WORDS.has(w));
  const own = tw.find((t) => TYPE_WORDS.has(t));
  return asked !== undefined && own !== undefined && asked !== own;
}

/**
 * The score of one searchable for a query, 0 when it does not match (today's `scoreOf`): every word of the query
 * begins a word of the text (or, from three letters, sits inside one); an exact junction 1000, a junction whose words
 * begin with the query's 800, any other junction match 600, any other row 100 (+ 50 when its first word matches).
 */
export function scoreOf(q: SearchQuery, s: Pick<SearchDoc, "text" | "no" | "junction">): number {
  const tw = wordsOf(s.text);
  return s.junction === undefined ? rowScore(q.words, tw) : junctionScore(q, tw, foldSearch(s.no ?? "").replace(/\s+/gu, ""));
}

const beginsWith = (core: readonly string[], [first = ""]: readonly string[]): boolean => core[0]?.startsWith(first) === true;
const withoutType = (words: readonly string[]): readonly string[] => words.filter((w) => !TYPE_WORDS.has(w));

function rowScore(words: readonly string[], tw: readonly string[]): number {
  if (words.length === 0 || wordsFound(words, tw) === null) return 0;
  return beginsWith(withoutType(tw), words) ? 150 : 100;
}

function junctionScore(q: SearchQuery, tw: readonly string[], no: string): number {
  if (no === q.number) return 1000;
  const named = withoutType(q.words);
  if (named.length === 0 || otherType(q.words, tw)) return 0;
  const found = wordsFound(named, tw);
  if (found === null) return 0;
  const core = withoutType(tw);
  if (core.join(" ") === named.join(" ")) return 1000;
  return found === "prefixes" && beginsWith(core, named) ? 800 : 600;
}

/**
 * How the query's words sit in the text's: every one begins a word ("prefixes"), or some, from three letters, only
 * sit inside one ("inside"); null when a word is in none.
 */
function wordsFound(named: readonly string[], tw: readonly string[]): "prefixes" | "inside" | null {
  let found: "prefixes" | "inside" = "prefixes";
  for (const w of named) {
    if (tw.some((t) => t.startsWith(w))) continue;
    if (w.length < 3 || !tw.some((t) => t.includes(w))) return null;
    found = "inside";
  }
  return found;
}

/** Levenshtein distance. */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const [i, x] of [...a].entries()) {
    const cur = [i + 1];
    for (const [j, y] of [...b].entries()) cur.push(Math.min(prev[j + 1]! + 1, cur[j]! + 1, prev[j]! + (x === y ? 0 : 1)));
    prev = cur;
  }
  return prev[b.length]!;
}

/** The junction names nearest a query that found nothing, closest first, within about a third of the query's length. */
export function suggestions(raw: string, names: readonly string[]): readonly string[] {
  const q = withoutType(wordsOf(raw)).join(" ");
  if (q.length < 2) return [];
  const limit = Math.max(2, Math.ceil(q.length / 3));
  return [...new Set(names)]
    .map((n) => {
      const f = withoutType(wordsOf(n)).join(" ");
      return { n, d: Math.min(editDistance(q, f), editDistance(q, f.slice(0, q.length)) + 1) };
    })
    .filter((x) => x.d <= limit)
    .sort((a, b) => a.d - b.d || a.n.localeCompare(b.n, "de"))
    .slice(0, SUGGESTIONS_MAX)
    .map((x) => x.n);
}

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", "#x27": "'", nbsp: " " };

/**
 * Each tag (from a "<" to the next ">") as a space, a "<" with no ">" after it kept: what `replace(/<[^>]*>/g, " ")`
 * does, in one pass over the text (the expression scans to the end from every "<" when no ">" follows).
 */
function withoutTags(html: string): string {
  let out = "";
  let from = 0;
  for (let open = html.indexOf("<"); open !== -1; open = html.indexOf("<", from)) {
    const close = html.indexOf(">", open);
    if (close === -1) break;
    out += html.slice(from, open) + " ";
    from = close + 1;
  }
  return out + html.slice(from);
}

/** The visible text of an HTML fragment: comments and tags dropped, entities decoded, spaces folded. */
export function textOf(html: string): string {
  return withoutTags(html.replace(/<!--[\s\S]*?-->/gu, " "))
    .replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/gu, (_m, e: string) => ENTITIES[e] as string)
    .replace(/\s+/gu, " ")
    .trim();
}

/** A row's line without its map part (" · Karte" and the app slot beside it): the words of a link, never the row's own. */
const withoutMapLinks = (html: string): string =>
  html
    .replace(new RegExp(String.raw`\s*·\s*<a href="[^"]*" rel="${MAP_REL}"[^>]*>[\s\S]*?</a>`, "gu"), "")
    .replace(/<!--vf-map:[^>]*-->/gu, "");

const pointOfRow = (html: string): { readonly lat: number; readonly lon: number } | null => {
  const m = /openstreetmap\.org\/\?mlat=(-?\d{1,2}\.\d+)&(?:amp;)?mlon=(-?\d{1,3}\.\d+)/u.exec(html);
  return m === null ? null : { lat: Number(m[1]), lon: Number(m[2]) };
};

const timeOf = (html: string): Date | null => instant(/<time[^>]*\sdatetime="([^"]+)"/u.exec(html)?.[1]);

/** Every row of every card of the rendered page: its kind, its id (or the card's), its text, its point and its Stand. */
function cardDocs(html: string): readonly SearchDoc[] {
  const starts = [...html.matchAll(/<(section|details) class="[^"]*\bmwk\b[^"]*" id="mwk-([a-z]+)"/gu)];
  return starts.flatMap((m, k): readonly SearchDoc[] => {
    const kind = KINDS.find((x) => x === m[2]);
    if (kind === undefined) return [];
    // a card ends with its own tag, and at the latest where the next one starts
    const card = html.slice(m.index, starts[k + 1]?.index);
    const [body = ""] = card.split(`</${String(m[1])}>`);
    const cardStand = timeOf(/<header[\s\S]*?<\/header>/u.exec(body)?.[0] ?? "");
    return [...body.matchAll(/<li(\s[^>]*)?>([\s\S]*?)<\/li>/gu)].map(([, attributes = "", inner = ""]) => {
      const id = /\sid="([^"]+)"/u.exec(attributes)?.[1] ?? `mwk-${kind}`;
      return { group: kind, text: textOf(withoutMapLinks(inner)), anchor: id, at: pointOfRow(inner), stand: timeOf(inner) ?? cardStand };
    });
  });
}

/** The route's searchables: every junction and every Land the page marks. */
function routeDocs(lang: Lang, html: string, junctions: readonly RoadJunction[], at: Date): readonly SearchDoc[] {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/gu)].map((m) => m[1]!));
  const js: SearchDoc[] = junctions.map((j) => ({ group: "junctions", text: j.name, no: j.number, junction: j, anchor: junctionAnchor(j), at: { lat: j.lat, lon: j.lon }, stand: at }));
  const names: Readonly<Record<string, string>> = BLOCKS_COPY[lang].entries.lands;
  const de: Readonly<Record<string, string>> = BLOCKS_COPY.de.entries.lands;
  const states = [...new Set(junctions.flatMap((j) => j.state ?? []))];
  const lands: SearchDoc[] = states.map((s) => ({ group: "lands", text: [...new Set([names[s] ?? s, de[s] ?? s])].join(" / "), anchor: landAnchor(s), at: null, stand: at }));
  return [...js, ...lands].filter((d) => ids.has(d.anchor));
}

/** The lines of the page's rules. */
function rulesDocs(html: string, at: Date): readonly SearchDoc[] {
  const [, after = ""] = html.split('id="mw-rules"');
  const [rules = ""] = after.split("</section>");
  return [...rules.matchAll(/<(li|p)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gu)].map((m) => ({ group: "rules", text: textOf(m[2] ?? ""), anchor: "mw-rules", at: null, stand: at }));
}

/** The groups in the page's order: the route first, the cards in the registry's order, the rules last. */
const GROUP_ORDER: readonly SearchGroup[] = ["junctions", "lands", ...KINDS, "rules"];

const cut = (s: string): string => (s.length <= RESULT_TEXT_MAX ? s : `${s.slice(0, RESULT_TEXT_MAX - 1).trimEnd()}…`);

/** "3 Treffer für „x“": the plural form of the count, the query put in after it (`plural` fills `{n}` alone). */
function foundText(lang: Lang, word: Plural, n: number, q: string): string {
  const mark = "\u0002";
  const forms = Object.fromEntries(Object.entries(word).map(([k, v]) => [k, v.split("{q}").join(mark)])) as typeof word;
  return plural(lang, forms, n).split(mark).join(q);
}

/** A junction's result label: its name, and its number in brackets when it has one. */
function junctionLabel(j: RoadJunction): string {
  return nameHtml(j.name) + (j.number === null || j.number === "" ? "" : ` (${nameHtml(j.number)})`);
}

function hitHtml(lang: Lang, road: string, h: SearchDoc, slug: (j: RoadJunction) => string, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.search;
  const j = h.junction;
  const label = j === undefined ? esc(cut(h.text)) : junctionLabel(j);
  const parts = [`<a href="#${esc(h.anchor)}">${label}</a>`];
  // today's hit: the junction's schematic kilometre from the start of the route (viafrei-api 2.7.1 `MotorwayExit.km`)
  const km = num(j?.km);
  if (km !== null) parts.push(esc(fill(c.km, { km: distanceText(lang, km * 1000) })));
  if (h.stand !== null) parts.push(`<span class="mws__stand">${esc(fill(c.stand, { t: berlinWhen(lang, h.stand, now) }))}</span>`);
  if (j !== undefined) parts.push(`<a href="${esc(motorwayExitPath(lang, road, slug(j)))}">${fillHtml(c.stretch, { junction: nameHtml(j.name) })}</a>`);
  const map = h.at === null ? "" : mapLink(lang, h.at.lat, h.at.lon);
  if (map !== "") parts.push(map.replace(/^\s*·\s*/u, ""));
  return `<li class="mws__hit">${parts.join(" · ")}</li>`;
}

/** A group's heading: the route's two, the rules, or the card kind's own word. */
function groupTitle(lang: Lang, g: SearchGroup): string {
  const c = BLOCKS_COPY[lang].mw.search;
  if (g === "junctions") return c.junctions;
  if (g === "lands") return c.lands;
  if (g === "rules") return c.rules;
  return BLOCKS_COPY[lang].mw.cards.kind[g];
}

type SearchInput = {
  readonly road: string;
  readonly junctions: readonly RoadJunction[] | null;
  /** The text asked (`?find=`), "" for none. */
  readonly find: string;
  /** The rendered page the results are read from. */
  readonly page: string;
  readonly slug: (j: RoadJunction) => string;
};

/** The box: its label, the text asked, and an example of what to ask, a junction of this road where it has one. */
function formHtml(lang: Lang, i: SearchInput, asked: string): string {
  const c = BLOCKS_COPY[lang].mw.search;
  const js = i.junctions ?? [];
  const example = js.find((j) => /^AS\b/u.test(j.name) || j.kind === "junction") ?? js.find((j) => j.name !== "");
  const exampleName = (example?.name ?? i.road).replace(/^AS\s+/u, "");
  return (
    `<form class="mws__form" method="get" action="${esc(motorwayPath(lang, i.road))}#mw-search" role="search">` +
    `<label for="mws-q">${fillHtml(c.label, { road: nameHtml(i.road) })}</label> <input id="mws-q" name="find" type="search" maxlength="${String(MOTORWAY_SEARCH_MAX)}" autocomplete="off" value="${esc(asked)}" aria-describedby="mws-hint"> ` +
    `<button type="submit">${esc(c.button)}</button><p class="motorway__note" id="mws-hint">${fillHtml(c.hint, { junction: nameHtml(exampleName) })}</p></form>`
  );
}

/** What stands above the results or in place of them: how many, and the way back. */
const statusHtml = (lang: Lang, i: SearchInput, said: string): string =>
  `<p class="mws__n" role="status" aria-live="polite">${esc(said)} · <a href="${esc(motorwayPath(lang, i.road))}">${esc(BLOCKS_COPY[lang].mw.search.reset)}</a></p>`;

/** Nothing found: the nearest junction names, and the search over every motorway. */
function noneHtml(lang: Lang, i: SearchInput, asked: string): string {
  const c = BLOCKS_COPY[lang].mw.search;
  const link = (n: string): string => `<a href="${esc(motorwayPath(lang, i.road) + "?find=" + encodeURIComponent(n))}#mw-search" translate="no">${esc(n)}</a>`;
  const near = suggestions(asked, (i.junctions ?? []).map((j) => j.name)).map(link).join(", ");
  return (
    statusHtml(lang, i, fill(c.none, { q: asked, road: i.road })) +
    (near === "" ? "" : `<p class="mws__did">${esc(c.didYouMean)} ${near}</p>`) +
    `<p><a href="${esc(pathFor("motorways", lang))}?q=${encodeURIComponent(asked.slice(0, INDEX_SEARCH_MAX))}">${esc(c.catalogue)}</a></p>`
  );
}

/** One group's results, the first of them, and how many more there are. */
function groupHtml(lang: Lang, i: SearchInput, g: SearchGroup, hits: readonly SearchDoc[], id: string, now: Date): string {
  const items = hits.slice(0, SEARCH_GROUP_MAX).map((h) => hitHtml(lang, i.road, h, i.slug, now)).join("");
  const left = hits.length - SEARCH_GROUP_MAX;
  const more = left > 0 ? `<p class="motorway__note">${esc(fill(BLOCKS_COPY[lang].mw.search.moreInGroup, { n: left }))}</p>` : "";
  return `<h3 class="motorway__h mws__g" id="${id}">${esc(groupTitle(lang, g))}</h3><ol class="mws__list" aria-labelledby="${id}">${items}</ol>${more}`;
}

/** The search box (always) and, for a query, its grouped results: the best hit's group first, then the page's order. */
export function motorwaySearchHtml(lang: Lang, i: SearchInput, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.search;
  const q = queryOf(i.find);
  const form = formHtml(lang, i, q.raw);
  if (q.raw === "") return `<section class="mws" id="mw-search" aria-label="${esc(fill(c.label, { road: i.road }))}">${form}</section>`;
  const hits = [...routeDocs(lang, i.page, i.junctions ?? [], now), ...cardDocs(i.page), ...rulesDocs(i.page, now)]
    .map((d) => ({ ...d, score: scoreOf(q, d) }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score);
  const [best] = hits;
  const groups = GROUP_ORDER.filter((g) => hits.some((h) => h.group === g)).sort((a, b) => Number(b === best?.group) - Number(a === best?.group));
  const found = groups.map((g, k) => groupHtml(lang, i, g, hits.filter((h) => h.group === g), `mws-g${String(k)}`, now)).join("");
  const body = found === "" ? noneHtml(lang, i, q.raw) : statusHtml(lang, i, foundText(lang, c.found, hits.length, q.raw)) + found;
  return `<section class="mws" id="mw-search" aria-labelledby="mws-t"><h2 class="motorway__h2" id="mws-t">${esc(fill(c.head, { road: i.road }))}</h2>${form}${body}</section>`;
}
