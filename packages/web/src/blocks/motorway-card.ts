/**
 * One card of the motorway page in the contract `filterCardsOf` reads (`<section class="pcard mwk" id="mwk-<kind>">`),
 * and the cards' layout as today's page lays them (its `layoutCards`, `quietLineHtml`): the cards in the tier order
 * (A live danger and blockage, B route and plan, C services, D reference; a card with entries before an empty one,
 * then the registry's order), every card that holds nothing folded into the "nothing reported" line after the grid
 * (`#mw-quiet`, one chip per kind, one "checked" time), a failed read standing in the grid with its error.
 */
import { esc } from "@viafrei/design";
import type { Lang } from "../site/pages.js";
import { berlinWhen, DWD_WARNINGS_FAMILY, instant, oldWarningsOf, type BlockRead } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { t } from "../i18n/index.js";
import { packed } from "../lib/card-pack.js";
import { standOf } from "../shared/answer-meta.js";

/** The freshness sign's shape by state (today's `FRESH_ICONS`): a symbol of the page's sprite (`iconSprite`). */
const FRESH_ICON = { live: "mwi-f-live", delayed: "mwi-f-delayed", stale: "mwi-f-stale", reference: "mwi-f-ref" } as const;
/** A kind's icon (0.11.7's `kindIcon`, `MOTORWAY_KIND_META`'s id: `mwi-` and the kind), a symbol of the page's sprite. */
export const kindIcon = (kind: string): string => `<svg class="mwi" aria-hidden="true" focusable="false"><use href="#mwi-${kind}"/></svg>`;
export const freshIcon = (state: keyof typeof FRESH_ICON): string => `<svg class="fresh__i" aria-hidden="true" focusable="false"><use href="#${FRESH_ICON[state]}"/></svg>`;

/**
 * The freshness sign of a card's answer: live with its Stand, or stale when the kept copy is past its life or the source
 * the Stand is read off is past its own cadence. The Stand is the freshest delivering source's (`standOf`), `family`'s
 * when given and the answer carries it (the motorway panels: the Autobahn GmbH tick).
 */
export function freshHtml(lang: Lang, r: BlockRead, now: Date, family?: string): string {
  const stand = standOf(r.meta, family);
  return signHtml(lang, new Date(stand?.at ?? r.meta.generatedAt), r.stale || stand?.stale === true ? "stale" : "live", now);
}

/**
 * The sign of one source alone: its own data instant, else when it was last checked, and "" when the answer carries
 * neither. Never another source's time (`freshHtml` falls back to it), which would be read as this one's.
 */
export function sourceFreshHtml(lang: Lang, r: BlockRead, now: Date, family: string): string {
  const own = r.meta.freshness?.find((f) => f.family === family);
  const at = instant(own?.dataAsOf) ?? instant(own?.lastCheckedAt);
  return at === null ? "" : signHtml(lang, at, r.stale || own?.stale === true ? "stale" : "live", now);
}

function signHtml(lang: Lang, at: Date, state: "stale" | "live", now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  // #986 (lost in the API move, rebuilt from the read's own time): the sign's shape from the page's sprite, and the empty
  // `.fresh__age` the page's script fills with the relative age ("vor 3 Min.") and keeps current
  return `<span class="fresh fresh--${state}">${freshIcon(state)}<span class="fresh__w">${esc(c.panels.state[state])}</span> · <time class="fresh__t" datetime="${esc(at.toISOString())}">${esc(fill(c.page.stand, { t: berlinWhen(lang, at, now) }))}</time><span class="fresh__age"></span></span>`;
}

/**
 * The freshness sign of a warnings card: that of the DWD's warnings when they are old (another weather source of the
 * answer may be current), none when they are old and no instant is known (the card's sentence says it), else the answer's.
 */
export function warningsFreshHtml(lang: Lang, r: BlockRead, now: Date): string {
  const old = oldWarningsOf(r);
  if (old === null) return freshHtml(lang, r, now);
  return old.at === null ? "" : freshHtml(lang, r, now, DWD_WARNINGS_FAMILY);
}

/**
 * One card in the contract `filterCardsOf` reads: header with the kind's icon (0.11.7's `cardHtml` head), the title, the
 * count and the freshness, then the body.
 */
export function cardHtml(lang: Lang, kind: string, title: string, n: number | null, fresh: string, body: string, o: { readonly foot?: string; readonly cls?: string; readonly nosnippet?: boolean; readonly retry?: CardRetry } = {}): string {
  const c = BLOCKS_COPY[lang].mw;
  const count = n === null ? "" : `<data class="mwk__n" value="${String(n)}">${esc(plural(lang, c.cards.entries, n))}</data>`;
  const retry = o.retry === undefined ? "" : ` data-retry="${esc(o.retry.href)}" data-retry-waits="${o.retry.waitsMs.join(",")}"`;
  const attrs = `id="mwk-${kind}" aria-labelledby="mwk-${kind}-t"${o.nosnippet === true ? " data-nosnippet" : ""}${retry}`;
  const cls = [o.cls === undefined ? "pcard mwk" : `pcard mwk ${o.cls}`, ...(o.retry === undefined ? [] : ["mwk--retry"])].join(" ");
  return `<section class="${cls}" ${attrs}><header class="pcard__head mwk__head">${kindIcon(kind)}<h3 class="pcard__title mwk__t" id="mwk-${kind}-t">${esc(title)}</h3>${count}${fresh}</header>${body}${o.foot ?? ""}</section>`;
}

/** That a card's answer was asked and did not come, in the words of all the kinds that have none of their own. */
export const unreadLine = (lang: Lang): string => `<p class="motorway__error">${esc(BLOCKS_COPY[lang].mw.cards.unread)}</p>`;
/** The card of a kind whose read failed: never left out as if there were nothing. `line`: the kind's own words for it. */
export const unreadCard = (lang: Lang, kind: keyof (typeof BLOCKS_COPY)[Lang]["mw"]["cards"]["kind"], line: string = unreadLine(lang)): string => cardHtml(lang, kind, BLOCKS_COPY[lang].mw.cards.kind[kind], null, "", line);

/** A card the browser asks again (`lib/motorway-retry.ts`): its fragment's address and the waits before each ask. */
export type CardRetry = { readonly href: string; readonly waitsMs: readonly number[] };

/**
 * A card's error: its sentence, as before; with a retry the loading sentence beside it, hidden, which the retry script
 * shows while it asks (`lib/motorway-retry.ts`).
 */
export function cardErrorHtml(lang: Lang, sentence: string, retry: CardRetry | undefined): string {
  const error = `<p class="motorway__error">${esc(sentence)}</p>`;
  return retry === undefined ? error : `${error}<p class="motorway__error" hidden>${esc(t(lang, "tile.loading"))}</p>`;
}

export const listHtml = (rows: readonly string[]): string => `<ul class="pcard__list motorway__list">${rows.join("")}</ul>`;

/** Today's page's card registry, in its order, each kind with its tier (its `MOTORWAY_KINDS`, `MOTORWAY_KIND_META`). */
export const CARD_KINDS = [
  ["closures", "A"],
  ["jams", "A"],
  ["warnings", "A"],
  ["weather", "A"],
  ["roadweather", "A"],
  ["roadworks", "B"],
  ["planned", "B"],
  ["crossings", "B"],
  ["detours", "B"],
  ["messages", "B"],
  ["lorry", "B"],
  ["parking", "C"],
  ["charging", "C"],
  ["fuel", "C"],
  ["cities", "C"],
  ["cameras", "C"],
  ["speed", "C"],
  ["bridges", "D"],
  ["borders", "D"],
] as const;
const PLACES = new Map<string, { readonly tier: string; readonly rank: number }>(CARD_KINDS.map(([k, tier], rank) => [k, { tier, rank }]));

type Laid = { readonly kind: string; readonly tier: string; readonly rank: number; /** Whether it counts no entry. */ readonly none: boolean; readonly failed: boolean; readonly html: string };

const CARD_RE = /^<section class="pcard mwk[^"]*" id="mwk-([a-z]+)"/u;
function parse(html: string): Laid {
  const kind = CARD_RE.exec(html)?.[1] ?? "";
  const place = PLACES.get(kind);
  if (place === undefined) throw new Error(`not a motorway card: ${html.slice(0, 80)}`);
  return { kind, ...place, none: html.includes('<data class="mwk__n" value="0">'), failed: html.includes('class="motorway__error"'), html };
}

/** Today's `compareCards`: the tier, then a card with entries before one without, then the registry. */
function compare(a: Laid, b: Laid): number {
  const t = a.tier.localeCompare(b.tier);
  if (t !== 0) return t;
  const e = Number(a.none) - Number(b.none);
  return e !== 0 ? e : a.rank - b.rank;
}

/** A card's opening tag: its classes after "mwk", its id, its heading's id, its nosnippet mark. */
const CHIP_OPEN_RE = /^<section class="pcard mwk([^"]*)" id="(mwk-[a-z]+)" aria-labelledby="([^"]+)"( data-nosnippet)?>/u;
/** A card's header: its title, its count (dropped), and the freshness after it. */
const CHIP_HEAD_RE = /^<header class="pcard__head mwk__head">(?:<svg class="mwi"[^>]*><use href="#mwi-[a-z]+"\/><\/svg>)?<h3 class="pcard__title mwk__t" id="[^"]+">([\s\S]*?)<\/h3>(?:<data class="mwk__n"[^>]*>[\s\S]*?<\/data>)?([\s\S]*?)<\/header>/u;
const CARD_END = "</section>";

/** A card read in its contract's three parts: the opening tag, the header, the body up to its closing tag. */
function chipParts(html: string): readonly [string, string, string, string, string, string, string] | null {
  const open = CHIP_OPEN_RE.exec(html);
  if (open === null || !html.endsWith(CARD_END)) return null;
  const rest = html.slice(open[0].length);
  const head = CHIP_HEAD_RE.exec(rest);
  if (head === null) return null;
  const [, cls = "", id = "", labelledBy = "", nosnippet = ""] = open;
  const [, title = "", fresh = ""] = head;
  return [cls, id, labelledBy, nosnippet, title, fresh, rest.slice(head[0].length, rest.length - CARD_END.length)];
}

/**
 * A card that holds nothing as a chip of the quiet line: its kind's icon and word (0.11.7's `chipHtml`; the icon hidden
 * on a phone, `.mwk-chip__s > .mwi`), and its body (the "none" sentence) in the fold.
 */
function chipOf(c: Laid): string {
  const m = chipParts(c.html);
  if (m === null) throw new Error(`a card out of its contract: ${c.kind}`);
  const [cls, id, head, nosnippet, title, fresh, body] = m;
  // a stale sign stands in the summary (never folded under "checked"); a live one in the fold
  const alarm = fresh.includes("fresh--stale");
  return (
    `<details class="mwk mwk-chip${cls}" id="${id}" aria-labelledby="${head}"${nosnippet}><summary class="mwk-chip__s">${kindIcon(c.kind)}<span class="mwk-chip__t" id="${head}">${title}</span>${alarm ? fresh : ""}</summary>` +
    `<div class="mwk__foldbody">${alarm ? "" : fresh}${body}</div></details>`
  );
}

type CardLayout = { readonly html: string; readonly grid: readonly string[]; readonly ref: readonly string[]; readonly quiet: readonly string[] };

/**
 * The lists' cards laid out as today's page lays them: the grid (`#mw-cards`) in the tier order, then the quiet line
 * (`#mw-quiet`) of the cards that hold nothing, with its one "checked" time (`checkedAt`, the live read's Stand).
 */
export function layoutCardsHtml(lang: Lang, cards: readonly string[], checkedAt: Date | null, now: Date): CardLayout {
  const laid = cards
    .filter((x) => x !== "")
    .map(parse)
    .sort(compare);
  const empty = (x: Laid): boolean => x.none && !x.failed;
  // #987 (lost in the API move, rebuilt from the cards the page already holds): the bridges and borders (tier D) stand
  // compact in their own block after the grid, never in it
  const grid = laid.filter((x) => !empty(x) && x.tier !== "D");
  const ref = laid.filter((x) => !empty(x) && x.tier === "D");
  const quiet = laid.filter(empty);
  const p = BLOCKS_COPY[lang].mw.panels;
  const checked = checkedAt === null ? "" : `<p class="mwk-quiet__checked"><time datetime="${esc(checkedAt.toISOString())}">${esc(fill(p.checked, { t: berlinWhen(lang, checkedAt, now) }))}</time></p>`;
  const html =
    (grid.length === 0 ? "" : `<div class="place__cards mwk-grid" id="mw-cards">${packed(grid.map((x) => x.html), (i) => grid[i]!.kind === "closures" || grid[i]!.kind === "jams")}</div>`) +
    (ref.length === 0 ? "" : `<div class="mwk-ref" id="mw-ref"><p class="mwk-ref__t">${esc(p.refBlock)}</p>${ref.map((x) => x.html).join("")}</div>`) +
    (quiet.length === 0 ? "" : `<div class="mwk-quiet" id="mw-quiet"><p class="mwk-quiet__lead">${esc(p.quiet)}</p>${quiet.map(chipOf).join("")}${checked}</div>`);
  return { html, grid: grid.map((x) => x.kind), ref: ref.map((x) => x.kind), quiet: quiet.map((x) => x.kind) };
}
