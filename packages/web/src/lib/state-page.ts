/**
 * The Land pages (#1074), read from viafrei-api (`resolveStatePageFromApi`, `resolveStateIndexFromApi`). The page's
 * head — title, description, robots, the Land's name in this language and the day it last changed — is carried on the
 * rendered page's root and read and STRIPPED here (`stateHeadOf`). A value that is not plausibly ours — empty, over its
 * bound, not naming the Land, markup or a slot left in it — is ignored, and the layout falls back to its own words.
 *
 * What an address resolves to is decided before anything renders (Astro lets only a PAGE answer with a redirect):
 *   - the slug (`/de/state/bayern`) → the page;
 *   - another spelling of one (`Bayern`, `by`, `bavaria`, `Thüringen`) → 301 to the slug;
 *   - anything else → the 404 page;
 *   - the API not answering → 503, never a redirect.
 *
 * No fuel figure travels this way (data-steward MF1): the page's fuel card is a plain link to the fuel page.
 */
import type { Lang } from "../site/pages.js";
import { stateAddress, statePath } from "../site/states.js";
import { unescapeAttr } from "./motorway-head.js";
import type { ApiCache } from "../api/cache.js";
import { readStateParts, readStateRoads, readStateRow, renderStateFragment, renderStateIndex, stateCodeOf, stateHeadAttrs } from "../blocks/state-page.js";
import { LAND_KEYS } from "@viafrei/design";

export const STATE_HEAD_TITLE_LIMIT = 100;
export const STATE_HEAD_DESCRIPTION_LIMIT = 240;

export const STATE_PAGE_SHAPE = /^<section class="statepage" id="statepage"([^>]*)>/;
export const STATE_INDEX_SHAPE = /^<section class="stateindex" id="stateindex"([^>]*)>/;

export type StateHead = {
  /** The fragment without the head attributes. */
  readonly html: string;
  readonly title: string | null;
  readonly description: string | null;
  /** The Land's name in the page's language, as the fragment wrote it. */
  readonly name: string | null;
  readonly lastmod: string | null;
};

function attr(attrs: string, name: string): string | null {
  const m = new RegExp(` ${name}="([^"]*)"`).exec(attrs);
  return m === null ? null : unescapeAttr(m[1] ?? "");
}

const clean = (v: string | null, limit: number, must: string | null): string | null => {
  if (v === null) return null;
  const t = v.trim();
  if (t === "" || t.length > limit || /[<>{}]|\bundefined\b|\bnull\b/.test(t) || (must !== null && !t.includes(must))) return null;
  return t;
};

/** The head off a Land page's fragment, and the fragment without it. `slug`: a fragment about another Land is not this page's. */
export function stateHeadOf(fragment: string, slug: string): StateHead {
  const root = STATE_PAGE_SHAPE.exec(fragment);
  if (root === null) return { html: fragment, title: null, description: null, name: null, lastmod: null };
  const attrs = root[1] ?? "";
  const mine = attr(attrs, "data-land") === slug;
  const name = mine ? clean(attr(attrs, "data-land-name"), 60, null) : null;
  const title = name === null ? null : clean(attr(attrs, "data-title"), STATE_HEAD_TITLE_LIMIT, name);
  const description = name === null ? null : clean(attr(attrs, "data-description"), STATE_HEAD_DESCRIPTION_LIMIT, name);
  const lm = attr(attrs, "data-lastmod");
  const lastmod = lm !== null && /^\d{4}-\d{2}-\d{2}$/.test(lm) ? lm : null;
  const kept = attrs.replace(/ data-(?:title|description|robots|land|land-name|lastmod)="[^"]*"/g, "");
  return { html: `<section class="statepage" id="statepage"${kept}>${fragment.slice(root[0].length)}`, title, description, name, lastmod };
}

/** The index fragment without its head attributes (the page map gives the index its title). */
export function stateIndexBody(fragment: string): string {
  const root = STATE_INDEX_SHAPE.exec(fragment);
  if (root === null) return fragment;
  const kept = (root[1] ?? "").replace(/ data-(?:title|description|robots|path)="[^"]*"/g, "");
  return `<section class="stateindex" id="stateindex"${kept}>${fragment.slice(root[0].length)}`;
}

export type StatePageAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing" }
  | { readonly kind: "redirect"; readonly to: `/${string}` }
  | { readonly kind: "page"; readonly slug: string; readonly path: `/${string}`; readonly head: StateHead };

/**
 * A Land page whose head is known before its cards: `head` from the page's own read (the Land's motorways; its `html`
 * empty), `page` the whole page once the card reads answered — the head it carries is the same (`stateHeadAttrs`).
 */
export type StateStreamAnswer =
  | { readonly kind: "unavailable" }
  | { readonly kind: "missing" }
  | { readonly kind: "redirect"; readonly to: `/${string}` }
  | { readonly kind: "page"; readonly slug: string; readonly path: `/${string}`; readonly head: StateHead; readonly page: Promise<StateHead> };

export type StateIndexAnswer = { readonly kind: "unavailable" } | { readonly kind: "page"; readonly html: string };

/** The API's path (viafrei-web#13): the site cache, the read deadline, the clock. */
export type StateApiPath = { readonly cache: ApiCache; readonly timeoutMs?: number; readonly now?: () => Date };

/**
 * A Land page from the API: the same addresses as the digest's (another spelling 301, no Land 404), then the Land's
 * motorways read — the page stands or falls with it (503) — and the other reads beside it, each failing in its card.
 */
export async function resolveStatePageFromApi(lang: Lang, raw: string, api: StateApiPath): Promise<StatePageAnswer> {
  const a = await resolveStatePageStreamed(lang, raw, api);
  return a.kind === "page" ? { kind: "page", slug: a.slug, path: a.path, head: await a.page } : a;
}

/**
 * The same page, its status and head decided by the page's own read alone: the card reads start beside it and are
 * awaited by the page's body (`StatePage.astro`), after its head and H1 have left.
 */
export async function resolveStatePageStreamed(lang: Lang, raw: string, api: StateApiPath): Promise<StateStreamAnswer> {
  const a = stateAddress(raw);
  if (a.kind === "respell") return { kind: "redirect", to: statePath(lang, a.slug) };
  const slug = a.kind === "none" ? null : a.slug;
  const code = slug === null ? null : stateCodeOf(slug);
  if (slug === null || code === null) return { kind: "missing" };
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  // the page's own read asks first, so it holds its permit before the card reads queue for theirs
  const roadsP = readStateRoads(api.cache, lang, code, t);
  const parts = readStateParts(api.cache, lang, code, t);
  const roads = await roadsP;
  if (roads === null) return { kind: "unavailable" };
  const head = stateHeadOf(`<section class="statepage" id="statepage"${stateHeadAttrs(lang, slug, code, roads)}>`, slug);
  const page = parts.then((p) => stateHeadOf(renderStateFragment(lang, slug, code, { roads, ...p }, api.now?.() ?? new Date()), slug));
  // its failure is the page body's to log and show (`streamedBlock`): marked handled until the body awaits it
  page.catch(() => undefined);
  return { kind: "page", slug, path: statePath(lang, slug), head: { ...head, html: "" }, page };
}

/** The index from the API: one read per Land; 503 only when none answers (a Land that does not is its unknown row). */
export async function resolveStateIndexFromApi(lang: Lang, api: StateApiPath): Promise<StateIndexAnswer> {
  const t = api.timeoutMs === undefined ? {} : { timeoutMs: api.timeoutMs };
  const rows = await Promise.all(LAND_KEYS.map((code) => readStateRow(api.cache, lang, code, t)));
  const html = renderStateIndex(lang, rows, api.now?.() ?? new Date());
  return html === null ? { kind: "unavailable" } : { kind: "page", html: stateIndexBody(html) };
}
