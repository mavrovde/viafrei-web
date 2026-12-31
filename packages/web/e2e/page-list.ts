/**
 * Every page type the site has, by its page file, with one address of it on the API stand-in. `test/page-list.test.ts`
 * reads `src/pages/[lang]` and fails on a page file this list does not name, so a new page type cannot be forgotten by the
 * suite that walks the list (`cards-first-page.e2e.ts`).
 */
import { SETTINGS } from "../src/lib/settings.js";
import { pathFor, type Lang } from "../src/site/pages.js";
import { townEnergyPath } from "../src/site/energy.js";
import { placePath } from "../src/site/places.js";
import { roadPath } from "../src/site/roads.js";
import { stationPath } from "../src/site/stations.js";
import { AUTOHOF_CHARGING_SLUG, AUTOHOF_FUEL_SLUG } from "./energy-autohof.js";

/** `file` is the page's file under `src/pages/[lang]`; `cards` the least number of cards with rows its fixture shows (0: the type has none). */
export type PageType = { readonly id: string; readonly file: string; readonly cards: number; readonly path: (base: string, lang: Lang) => Promise<string> };

/** The first address `re` finds on a page; a fixture that names none is an error, never an empty pass. */
async function firstHref(base: string, path: string, re: RegExp, what: string): Promise<string> {
  const html = await (await fetch(base + path)).text();
  const m = re.exec(html)?.[1];
  if (m === undefined) throw new Error(`${path} names no ${what}: the fixture changed, and this list refuses to pass on nothing`);
  return m.startsWith("/") ? m : new URL(m, base + path).pathname;
}
const at = (f: (lang: Lang) => string) => (_base: string, lang: Lang): Promise<string> => Promise.resolve(f(lang));

export const PAGE_TYPES: readonly PageType[] = [
  { id: "home", file: "index.astro", cards: 8, path: at((l) => `/${l}`) },
  { id: "home with a place", file: "index.astro", cards: 20, path: at((l) => `/${l}?at=ags:05315000`) },
  { id: "place", file: "place/[slug].astro", cards: 12, path: at((l) => placePath(l, "koeln")) },
  { id: "motorways", file: "autobahn.astro", cards: 0, path: at((l) => `/${l}/autobahn`) },
  { id: "motorway", file: "autobahn/[road]/[...rest].astro", cards: 10, path: at((l) => `/${l}/autobahn/a7`) },
  { id: "exit", file: "autobahn/[road]/[...rest].astro", cards: 15, path: (b, l) => firstHref(b, `/${l}/autobahn/a7`, new RegExp(`<a href="(/${l}/autobahn/a7/exit-[a-z0-9-]+)"`, "u"), "junction") },
  { id: "stations", file: "station.astro", cards: 1, path: at((l) => `/${l}/station`) },
  { id: "station", file: "station/[slug].astro", cards: 15, path: at((l) => stationPath(l, "koeln-hbf")) },
  { id: "stop", file: "station/[slug]/stop/[stop].astro", cards: 0, path: (b, l) => firstHref(b, stationPath(l, "koeln-hbf"), /<a [^>]*href="([^"]*\/stop\/[^"]+)"/u, "stop") },
  { id: "roads", file: "road.astro", cards: 0, path: at((l) => `/${l}/road`) },
  { id: "road", file: "road/[...rest].astro", cards: 0, path: async (b, l) => roadPath(l, (await firstHref(b, "/sitemap-roads-de.xml", /<loc>https?:\/\/[^/]+(\/[^<]+)<\/loc>/u, "road")).slice(roadPath("de", "").length)) },
  { id: "states", file: "states.astro", cards: 0, path: at((l) => `/${l}/states`) },
  { id: "state", file: "state/[slug].astro", cards: 0, path: at((l) => `/${l}/state/bayern`) },
  { id: "fuel in a town", file: "place/[slug]/fuel.astro", cards: 2, path: at((l) => townEnergyPath("fuel", l, "koeln")) },
  { id: "charging in a town", file: "place/[slug]/charging.astro", cards: 5, path: at((l) => townEnergyPath("charging", l, "berlin")) },
  { id: "charging", file: "charging.astro", cards: 2, path: at((l) => `/${l}/charging`) },
  { id: "charging site", file: "charging/[slug].astro", cards: 5, path: at((l) => `/${l}/charging/${AUTOHOF_CHARGING_SLUG}`) },
  { id: "fuel", file: "fuel.astro", cards: 1, path: at((l) => `/${l}/fuel`) },
  { id: "fuel station", file: "fuel/[slug].astro", cards: 5, path: at((l) => `/${l}/fuel/${AUTOHOF_FUEL_SLUG}`) },
  { id: "connect", file: "connect.astro", cards: 0, path: at((l) => pathFor("connect", l)) },
  { id: "examples", file: "examples.astro", cards: 0, path: at((l) => `/${l}/examples`) },
  { id: "business", file: "business.astro", cards: 4, path: at((l) => `/${l}/business`) },
  { id: "developers", file: "developers.astro", cards: 0, path: at((l) => `/${l}/developers`) },
  { id: "news", file: "news.astro", cards: 0, path: at((l) => pathFor("news", l)) },
  { id: "search", file: "search.astro", cards: 0, path: at((l) => `/${l}/search?q=koeln`) },
];

/** The page files with no card at all: the legal texts, the page on the site itself and the error page. */
export const TEXT_PAGES = ["404.astro", "about.astro", "datenschutz.astro", "impressum.astro", "terms.astro"] as const;

/** A card of any page type. */
export const CARDS = "main :is(.pcard, .tile, .tile__panel, .mwk, .motorway-top, .station-top, .card)";
/** A card's rows: its list items and table rows, less the ones that are no data: a credit line, a how-to step, the lamp's rule, a question, a search field's suggestion. */
export const ROWS = ":is(li, tbody tr):not(:is(.credits, .sources, .csteps, .cdiag__steps, .ampel__how, .askai, .place-suggest) *)";

/**
 * The lists that stand whole however long they are, by a class or an id on the list or around it, each with its reason.
 * Every other list shows one page and keeps the rest behind its next-page line (owner 2026-12-22: "next pages must be
 * fold"); a new list longer than a page fails until it is paged or named here.
 */
export const WHOLE_LISTS: Readonly<Record<string, string>> = {
  crumbs: "the way to the page",
  jumps__row: "the page's jump links",
  chips: "filter links",
  "news-chips": "filter links",
  motorway__legend: "a map's legend",
  timeline__bars: "a chart's 24 hours",
  railampel: "the lamp's one line per kind of transport",
  ampel__why: "the lamp's reasons, one line per kind, each a link to its card",
  "place-suggest__list": "a search field's suggestions",
  "motorway-index": "the index of the motorways",
  stateindex__list: "the index of the sixteen Laender",
  "stpage-list": "the index of the stations or roads",
  statepage__maproads: "links to the Land's motorways under its map",
  roadpage__places: "links to the road's towns",
  "fuel-cities__list": "links to the towns' fuel cards",
  "fuel-board__lands": "fuel prices never fold (FS5)",
  credits: "sources never fold away from data in view (FS1)",
  toolgroups: "the index of the assistant's tools, names only",
  steps: "a how-to",
  "biz-how": "a how-to",
  proof__catalogue: "text",
  "biz-licences": "text",
  catalogue: "text",
  badges: "text",
  "motorway-faq": "text",
  limits: "text",
  contract: "text",
  code: "text",
};
/** A page of rows: the same in a motorway's card and in every other list; a list with its own next-page line may show its own page. */
export const LONGEST = { motorwayCard: SETTINGS.foldCardRows, list: SETTINGS.foldCardRows } as const;
