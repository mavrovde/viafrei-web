/**
 * Search on the API road page, as today's page has it (the main app's `motorway-search.ts` and `searchHtml`): the box
 * always, and for `?find=` the grouped results, read off the SAME rendered page, so a result can only point at a row the
 * page shows. What is searched: the junctions (name and number), the Länder, every card row of the grid and the rules.
 * No script: a GET form, so a search is an ordinary, shareable page, which the shell renders `noindex` and never keeps.
 */
import { esc, MAP_REL } from "@viafrei/design";
import { motorwayExitPath, motorwayPath } from "../site/motorways.js";
import { pathFor, type Lang } from "../site/pages.js";
import { berlinWhen } from "./common.js";
import { BLOCKS_COPY, fill, plural, type Plural } from "./copy.js";
import { mapLink } from "./map-app.js";
import { CARD_KINDS } from "./motorway-card.js";
import { junctionAnchor, landAnchor, type RoadJunction } from "./motorway-first.js";
import { distanceText } from "./place-fuel.js";

/** The longest query read (the shell's `MOTORWAY_SEARCH_MAX`). */
export const MOTORWAY_SEARCH_MAX = 60;
/** How many suggestions a query that found nothing gets. */
export const SUGGESTIONS_MAX = 5;
/** How many results one group lists (the rest are counted, never dropped silently). */
export const SEARCH_GROUP_MAX = 12;
/** The longest text a result prints of its row. */
export const RESULT_TEXT_MAX = 180;

/** The words of the signs and the LCL that mean one thing, folded: each alias → its one word. */
const ABBREVIATIONS: Readonly<Record<string, string>> = {
  as: "as", anschlussstelle: "as", ausfahrt: "as",
  ak: "ak", kreuz: "ak", kr: "ak", autobahnkreuz: "ak",
  ad: "ad", dreieck: "ad", dr: "ad", autobahndreieck: "ad",
  rastanlage: "rast", raststaette: "rast", rastst: "rast", rasthof: "rast", rastplatz: "rast", tr: "rast",
  tankstelle: "tank", tanken: "tank", str: "strasse",
};
const TYPE_WORDS: ReadonlySet<string> = new Set(["as", "ak", "ad"]);

/** German folding: lower case, ä/ö/ü/ß spelled out, every other accent dropped, anything not a letter or digit a space. */
export function foldSearch(s: string): string {
  return s
    .toLocaleLowerCase("de")
    .replaceAll("ä", "ae")
    .replaceAll("ö", "oe")
    .replaceAll("ü", "ue")
    .replaceAll("ß", "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/gu, "")
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();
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
  const number = named.length === 1 && /^\d{1,3}[a-z]?$/u.test(named[0]!) ? named[0]! : null;
  return { raw: q, words, number };
}

/** A group of results: the route's own groups, every card kind, the rules. */
type CardKind = (typeof CARD_KINDS)[number][0];
const KINDS: readonly CardKind[] = CARD_KINDS.map(([k]) => k);
export type SearchGroup = "junctions" | "lands" | CardKind | "rules";

export type SearchDoc = {
  readonly group: SearchGroup;
  readonly text: string;
  readonly no?: string | null;
  readonly junction?: RoadJunction;
  readonly anchor: string;
  readonly at: { readonly lat: number; readonly lon: number } | null;
  readonly stand: Date | null;
};

/**
 * The score of one searchable for a query, 0 when it does not match (today's `scoreOf`): every word of the query
 * begins a word of the text (or, from three letters, sits inside one); an exact junction 1000, a junction whose words
 * begin with the query's 800, any other junction match 600, any other row 100 (+ 50 when its first word matches).
 */
/** Whether the query asks one junction type (AS, AK, AD) and the junction's name is another. */
function otherType(words: readonly string[], tw: readonly string[]): boolean {
  const asked = words.find((w) => TYPE_WORDS.has(w));
  const own = tw.find((t) => TYPE_WORDS.has(t));
  return asked !== undefined && own !== undefined && asked !== own;
}

export function scoreOf(q: SearchQuery, s: Pick<SearchDoc, "text" | "no" | "junction">): number {
  if (q.words.length === 0) return 0;
  const isJ = s.junction !== undefined;
  const tw = wordsOf(s.text);
  const no = s.no === undefined || s.no === null ? null : foldSearch(s.no).replace(/\s+/gu, "");
  if (isJ && q.number !== null && no !== null && no === q.number) return 1000;
  if (isJ && otherType(q.words, tw)) return 0;
  const named = q.words.filter((w) => !TYPE_WORDS.has(w) || !isJ);
  if (named.length === 0) return 0;
  const found = wordsFound(named, tw);
  if (found === null) return 0;
  const prefixes = found === "prefixes";
  const core = tw.filter((t) => !TYPE_WORDS.has(t));
  const atStart = core[0] !== undefined && named[0] !== undefined && core[0].startsWith(named[0]);
  if (isJ) {
    if (core.join(" ") === named.join(" ")) return 1000;
    return prefixes && atStart ? 800 : 600;
  }
  return 100 + (atStart ? 50 : 0);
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

/** Levenshtein distance, bounded by `max` (anything above is `max + 1`). */
export function editDistance(a: string, b: string, max = 99): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** The junction names nearest a query that found nothing, closest first, within about a third of the query's length. */
export function suggestions(raw: string, names: readonly string[]): readonly string[] {
  const q = wordsOf(raw).filter((w) => !TYPE_WORDS.has(w)).join(" ");
  if (q.length < 2) return [];
  const limit = Math.max(2, Math.ceil(q.length / 3));
  return [...new Set(names)]
    .map((n) => {
      const f = wordsOf(n).filter((w) => !TYPE_WORDS.has(w)).join(" ");
      return { n, d: Math.min(editDistance(q, f, limit), editDistance(q, f.slice(0, q.length), limit) + 1) };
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
  for (let open = html.indexOf("<"); open >= 0; open = html.indexOf("<", from)) {
    const close = html.indexOf(">", open);
    if (close < 0) break;
    out += html.slice(from, open) + " ";
    from = close + 1;
  }
  return out + html.slice(from);
}

/** The visible text of an HTML fragment: comments and tags dropped, entities decoded, spaces folded. */
export function textOf(html: string): string {
  return withoutTags(html.replace(/<!--[\s\S]*?-->/gu, " "))
    .replace(/&(amp|lt|gt|quot|#39|#x27|nbsp);/gu, (_m, e: string) => ENTITIES[e] ?? " ")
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

const timeOf = (html: string): Date | null => {
  const m = /<time[^>]*\sdatetime="([^"]+)"/u.exec(html);
  const d = m === null ? null : new Date(m[1]!);
  return d === null || Number.isNaN(d.getTime()) ? null : d;
};

/** Every row of every card of the rendered page: its kind, its id (or the card's), its text, its point and its Stand. */
export function cardDocs(html: string): readonly SearchDoc[] {
  const out: SearchDoc[] = [];
  const kinds = new Set<string>(KINDS);
  const starts = [...html.matchAll(/<(?:section|details) class="[^"]*\bmwk\b[^"]*" id="mwk-([a-z]+)"/gu)];
  starts.forEach((m, k) => {
    const kind = m[1] ?? "";
    if (!kinds.has(kind)) return;
    const end = html.indexOf(m[0].startsWith("<details") ? "</details>" : "</section>", m.index);
    const body = html.slice(m.index, Math.min(end < 0 ? html.length : end, starts[k + 1]?.index ?? html.length));
    const cardStand = timeOf(/<header[\s\S]*?<\/header>/u.exec(body)?.[0] ?? "");
    for (const li of body.matchAll(/<li(\s[^>]*)?>([\s\S]*?)<\/li>/gu)) {
      const inner = li[2] ?? "";
      const text = textOf(withoutMapLinks(inner));
      if (text === "") continue;
      const id = /\sid="([^"]+)"/u.exec(li[1] ?? "")?.[1] ?? `mwk-${kind}`;
      out.push({ group: kind as SearchGroup, text, anchor: id, at: pointOfRow(inner), stand: timeOf(inner) ?? cardStand });
    }
  });
  return out;
}

/** The route's searchables (every junction, every Land the route marks) and the rules' lines. */
export function pageDocs(lang: Lang, html: string, junctions: readonly RoadJunction[] | null, at: Date): readonly SearchDoc[] {
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/gu)].map((m) => m[1]!));
  const js = junctions ?? [];
  const route: SearchDoc[] = js.filter((j) => ids.has(junctionAnchor(j))).map((j) => ({ group: "junctions", text: j.name, no: j.number, junction: j, anchor: junctionAnchor(j), at: { lat: j.lat, lon: j.lon }, stand: at }));
  const names = BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>;
  const de = BLOCKS_COPY.de.entries.lands as Readonly<Record<string, string>>;
  const lands: SearchDoc[] = [...new Set(js.map((j) => j.state).filter((s): s is string => s !== null && ids.has(landAnchor(s))))].map((s) => ({ group: "lands", text: [...new Set([names[s] ?? s, de[s] ?? s])].join(" / "), anchor: landAnchor(s), at: null, stand: at }));
  const rulesAt = html.indexOf('id="mw-rules"');
  const rulesHtml = rulesAt < 0 ? "" : html.slice(rulesAt, html.indexOf("</section>", rulesAt));
  const rules: SearchDoc[] = [...rulesHtml.matchAll(/<(li|p)(\s[^>]*)?>([\s\S]*?)<\/\1>/gu)].flatMap((m) => {
    const text = textOf(m[3] ?? "");
    return text === "" ? [] : [{ group: "rules" as const, text, anchor: "mw-rules", at: null, stand: at }];
  });
  return [...route, ...lands, ...cardDocs(html), ...rules];
}

/** The groups in the page's order: the route first, the cards in the registry's order, the rules last. */
export const GROUP_ORDER: readonly SearchGroup[] = ["junctions", "lands", ...KINDS, "rules"];

const cut = (s: string): string => (s.length <= RESULT_TEXT_MAX ? s : `${s.slice(0, RESULT_TEXT_MAX - 1).trimEnd()}…`);

/** "3 Treffer für „x“": the plural form of the count, the query put in after it (`plural` fills `{n}` alone). */
function foundText(lang: Lang, word: Plural, n: number, q: string): string {
  const mark = "\u0002";
  const forms = Object.fromEntries(Object.entries(word).map(([k, v]) => [k, v.split("{q}").join(mark)])) as typeof word;
  return plural(lang, forms, n).split(mark).join(q);
}

type Hit = SearchDoc & { readonly score: number };

/** A junction's result label: its name, and its number in brackets when it has one. */
function junctionLabel(j: RoadJunction): string {
  const no = j.number === null || j.number === "" ? "" : ` (<span translate="no">${esc(j.number)}</span>)`;
  return `<span translate="no">${esc(j.name)}</span>${no}`;
}

function hitHtml(lang: Lang, road: string, h: Hit, slug: (j: RoadJunction) => string, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.search;
  const j = h.junction;
  const label = j === undefined ? esc(cut(h.text)) : junctionLabel(j);
  const parts = [`<a href="#${esc(h.anchor)}">${label}</a>`];
  // today's hit: the junction's schematic kilometre from the start of the route (viafrei-api 2.7.1 `MotorwayExit.km`)
  if (typeof j?.km === "number" && Number.isFinite(j.km)) parts.push(esc(fill(c.km, { km: distanceText(lang, j.km * 1000) })));
  if (h.stand !== null) parts.push(`<span class="mws__stand">${esc(fill(c.stand, { t: berlinWhen(lang, h.stand, now) }))}</span>`);
  if (j !== undefined) {
    const name = `<span translate="no">${esc(j.name)}</span>`;
    parts.push(`<a href="${esc(motorwayExitPath(lang, road, slug(j)))}">${esc(fill(c.stretch, { junction: "\u0000" })).replace("\u0000", () => name)}</a>`);
  }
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

export type SearchInput = {
  readonly road: string;
  readonly junctions: readonly RoadJunction[] | null;
  /** The text asked (`?find=`), "" for none. */
  readonly find: string;
  /** The rendered page the results are read from. */
  readonly page: string;
  readonly slug: (j: RoadJunction) => string;
};

/** The search box (always) and, for a query, its grouped results. */
export function motorwaySearchHtml(lang: Lang, i: SearchInput, now: Date): string {
  const c = BLOCKS_COPY[lang].mw.search;
  const q = queryOf(i.find);
  const road = `<span translate="no">${esc(i.road)}</span>`;
  const label = esc(fill(c.label, { road: "\u0000" })).replace("\u0000", () => road);
  const js = i.junctions ?? [];
  const example = js.find((j) => /^AS\b/u.test(j.name) || j.kind === "AS" || j.kind === "junction") ?? js.find((j) => j.name !== "");
  const exampleName = (example?.name ?? i.road).replace(/^AS\s+/u, "");
  const hint = esc(fill(c.hint, { junction: "\u0000" })).replace("\u0000", () => `<span translate="no">${esc(exampleName)}</span>`);
  const action = motorwayPath(lang, i.road);
  const form =
    `<form class="mws__form" method="get" action="${esc(action)}#mw-search" role="search">` +
    `<label for="mws-q">${label}</label> <input id="mws-q" name="find" type="search" maxlength="${String(MOTORWAY_SEARCH_MAX)}" autocomplete="off" value="${esc(q.raw)}" aria-describedby="mws-hint"> ` +
    `<button type="submit">${esc(c.button)}</button><p class="motorway__note" id="mws-hint">${hint}</p></form>`;
  if (q.raw === "") return `<section class="mws" id="mw-search" aria-label="${esc(fill(c.label, { road: i.road }))}">${form}</section>`;
  const hits: Hit[] = pageDocs(lang, i.page, i.junctions, now)
    .map((d, k) => ({ d, k, score: scoreOf(q, d) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.k - b.k)
    .map((x) => ({ ...x.d, score: x.score }));
  const reset = `<a href="${esc(action)}">${esc(c.reset)}</a>`;
  let body: string;
  if (hits.length === 0) {
    const s = suggestions(q.raw, js.map((j) => j.name));
    const suggested = (n: string): string => `<a href="${esc(action + "?find=" + encodeURIComponent(n))}#mw-search" translate="no">${esc(n)}</a>`;
    const sugg = s.length === 0 ? "" : `<p class="mws__did">${esc(c.didYouMean)} ${s.map(suggested).join(", ")}</p>`;
    body =
      `<p class="mws__n" role="status" aria-live="polite">${esc(fill(c.none, { q: q.raw, road: i.road }))} · ${reset}</p>` +
      sugg +
      `<p><a href="${esc(pathFor("motorways", lang))}?q=${encodeURIComponent(q.raw.slice(0, 40))}">${esc(c.catalogue)}</a></p>`;
  } else {
    const best = hits[0]!.group;
    const groups = GROUP_ORDER.map((g) => ({ g, hs: hits.filter((h) => h.group === g) }))
      .filter((x) => x.hs.length > 0)
      .sort((a, b) => Number(b.g === best) - Number(a.g === best));
    const title = (g: SearchGroup): string => groupTitle(lang, g);
    body =
      `<p class="mws__n" role="status" aria-live="polite">${esc(foundText(lang, c.found, hits.length, q.raw))} · ${reset}</p>` +
      groups
        .map(({ g, hs }, k) => {
          const more = hs.length > SEARCH_GROUP_MAX ? `<p class="motorway__note">${esc(fill(c.moreInGroup, { n: hs.length - SEARCH_GROUP_MAX }))}</p>` : "";
          return `<h3 class="motorway__h mws__g" id="mws-g${String(k)}">${esc(title(g))}</h3><ol class="mws__list" aria-labelledby="mws-g${String(k)}">${hs
            .slice(0, SEARCH_GROUP_MAX)
            .map((h) => hitHtml(lang, i.road, h, i.slug, now))
            .join("")}</ol>${more}`;
        })
        .join("");
  }
  return `<section class="mws" id="mw-search" aria-labelledby="mws-t"><h2 class="motorway__h2" id="mws-t">${esc(fill(c.head, { road: i.road }))}</h2>${form}${body}</section>`;
}
