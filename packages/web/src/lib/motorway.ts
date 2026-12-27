/**
 * The motorway pages' address rules (#715, #892, #901): the search text, the view query a page keeps, the form marks,
 * the layers, the index's choice and the exit segment's shape. The pages are written from viafrei-api's answers
 * (`lib/motorway-page.ts`).
 */
import { showQuery } from "./motorway-filter.js";
import { carriesChargingFilterForm, chargingFilterForward } from "./charging-filter.js";
import { SETTINGS } from "./settings.js";

/**
 * The person's choice on a motorway page (#716, #892): the stretch and the
 * direction from the PATH (`segments`, at most two: `nesselwang-to-kempten`,
 * `exit-138-nesselwang`, `towards-wuerzburg`), the form's fields (`from`,
 * `to`: junction slugs; `dir`: pos/neg) and the layers (`layer`, with `f=1`
 * when the form was sent) — only these names, each by its own shape, in a
 * fixed order. Empty: the bare page. Anything else in the address is dropped.
 *
 * LEGACY (#892, removed by #898): `from`/`to` may be BASt location codes; the
 * shell's temporary 301 (`site/legacy-redirects.ts`) is the one caller that
 * sends them.
 */
/**
 * #996 (2.3.23): the search text of a motorway page (`?find=`), by the digest's own rule (`pageSearchOf`): letters (an
 * umlaut too), digits, spaces and `.-()/`, at most `MOTORWAY_SEARCH_MAX` characters. "" for none. Not `q`: no measured
 * page but the motorway index carries a parameter Google reads as a site search (privacy page § 5, "Suche").
 */
export const MOTORWAY_SEARCH_MAX = 60;
export function motorwaySearchText(params: URLSearchParams): string {
  return (params.get("find") ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} .\-()/]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, MOTORWAY_SEARCH_MAX);
}

/** The view options of a motorway address (#892): the layers, which stay a query and are never part of the path. */
export function motorwayViewQuery(params: URLSearchParams): string {
  // #890: the radius of "around you" is a view option too — kept by a redirect, dropped by the canonical.
  const r = params.get("r");
  const radius = r !== null && /^\d{1,3}$/.test(r) ? [`r=${r}`] : [];
  // #901 D9: the type filter's choice is a view option too (the registry's kinds only, never a position).
  const show = showQuery(params);
  // #996: the search survives a redirect to the canonical path of the stretch it was asked on.
  const q = motorwaySearchText(params);
  // #1081: the charging filter survives a redirect too
  const ev = chargingFilterForward(params);
  const tail = [...radius, ...(show === "" ? [] : [show]), ...(q === "" ? [] : [`find=${encodeURIComponent(q)}`]), ...(ev === "" ? [] : [ev])];
  if (params.get("f") !== "1") return tail.join("&");
  return ["f=1", ...MOTORWAY_LAYERS.filter((l) => params.getAll("layer").includes(l)).map((l) => `layer=${l}`), ...tail].join("&");
}

/** How the digest's filter form begins (`filterHtml` in `presentation/motorway-layers-html.ts`). */
export const MOTORWAY_FORM_MARK = '<form class="motorway__filter"';

/**
 * Whether a motorway fragment carries the filter form (2.1.15 review): the
 * page's `form-action 'self'` follows the fragment it embeds, so a fragment
 * without the form (a road with no junction to choose) keeps `'none'`.
 */
/** #996: how the digest's search form on a motorway page begins (`searchHtml` in `presentation/motorway-search-html.ts`). */
export const MOTORWAY_SEARCH_FORM_MARK = '<form class="mws__form"';

export function carriesMotorwayForm(html: string): boolean {
  return html.includes(MOTORWAY_FORM_MARK) || html.includes(MOTORWAY_SEARCH_FORM_MARK) || carriesChargingFilterForm(html);
}

/** The layer names the digest's filter knows (`LAYER_IDS` of `analysis/motorway-view.ts`, pinned by `test/motorway-716.test.ts`). */
export const MOTORWAY_LAYERS = ["events", "parking", "charging", "weather", "cameras"] as const;

/** The longest query the index's form takes (the main app's `INDEX_SEARCH_MAX`), and the longest with a digit (a motorway number). */
export const INDEX_SEARCH_MAX = SETTINGS.motorwayIndexSearchMax;
const INDEX_NUMBER_MAX = 12;
/** What the index is searched for (`q`): letters, digits, spaces, `.` and `-` alone, cut to its length. */
export function motorwaySearchOf(params: URLSearchParams): string {
  const raw = params.get("q") ?? "";
  return raw
    .normalize("NFC")
    .replace(/[^\p{L}\p{N} .\-]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, /\d/u.test(raw) ? INDEX_NUMBER_MAX : INDEX_SEARCH_MAX);
}

/**
 * The index's search and order (#716 C1, 2.1.16): `q` and `sort=worst`/`sort=number` (#1182: the bare index is
 * most-affected first) —
 * only these, each by its own shape. Empty: the bare index, the only one kept.
 * #996 (2.3.23): `q` is a motorway number (at most 12 characters, as before) or
 * a junction or a town (letters, an umlaut too, digits, spaces, `.` and `-`, at
 * most `WEB_MOTORWAY_INDEX_SEARCH_MAX`) — the digest's `indexQueryOf` rule.
 */
export function motorwayIndexChoice(params: URLSearchParams): string {
  const out: string[] = [];
  const q = motorwaySearchOf(params);
  if (q !== "") out.push(`q=${encodeURIComponent(q)}`);
  // #1182: the bare index is most-affected first; the natural order is the one asked for by name
  const sort = params.get("sort");
  if (sort === "worst" || sort === "number") out.push(`sort=${sort}`);
  return out.join("&");
}

/** One indexable exit page of the exit catalogue (#1025): its motorway, its path segment, and the day its live state last started moving (null: none stated). */
export type ExitRegisterEntry = { readonly road: string; readonly slug: string; readonly day: string | null };

/** The shape of an exit segment (`exit-1-hamburg-horn`, `exit-nesselwang`): what `exitSlug` builds and nothing else. */
export const EXIT_SEGMENT = /^exit(?:-[a-z0-9]+)+$/;
