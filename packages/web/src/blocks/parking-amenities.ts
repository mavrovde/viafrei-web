/**
 * #891: a parking site's amenities as 0.11.7 prints them on the place cards (`amenitiesHtml`, `amenityChipsHtml`):
 * the line the publisher states ("Ausstattung laut Herausgeber: WC · Dusche", or "Ausstattung: keine Angaben"), and
 * over the list one chip per amenity a listed site states. A chip is a checkbox; `site.css` hides, with `:has()`, every
 * row after the chips whose line lacks the checked amenity's class (`am-shower`). Only a PRESENT amenity becomes a
 * class, so a stated "no" never satisfies a chip. From the site's own `amenities` ({present, absent}) in the answer.
 */
import { esc } from "@viafrei/design";
import COPY from "./copy/parking-amenities.json" with { type: "json" };
import type { Lang } from "../site/pages.js";
import { arr, isObj } from "../shared/json.js";

/** An amenity of the vocabulary; every language has its words (`COPY.langs`). */
type Amenity = keyof typeof COPY.langs.de.yes;
type Words = { readonly head: string; readonly none: string; readonly yes: Readonly<Record<Amenity, string>>; readonly no: Readonly<Record<Amenity, string>>; readonly chips: { readonly legend: string; readonly hint: string } };
const WORDS = COPY.langs as Readonly<Record<Lang, Words>>;
const ORDER = COPY.order as readonly Amenity[];
/** At most this many chips: what a person filters by, never the vocabulary (today's `AMENITY_CHIPS_MAX`). */
const AMENITY_CHIPS_MAX = 5;

/** The amenities a site's publisher states present, in vocabulary order. */
const presentOf = (a: unknown): readonly Amenity[] => (isObj(a) ? ORDER.filter((x) => arr(a["present"]).includes(x)) : []);

/** One site's amenity line (see the file's head). */
export function amenitiesHtml(lang: Lang, a: unknown): string {
  const w = WORDS[lang];
  const present = presentOf(a);
  const absent = isObj(a) ? ORDER.filter((x) => arr(a["absent"]).includes(x) && !present.includes(x)) : [];
  if (present.length + absent.length === 0) return `<span class="pcard__sub pcard__amen">${esc(w.none)}</span>`;
  const words = [...present.map((x) => w.yes[x]), ...absent.map((x) => w.no[x])].map((x) => esc(x)).join(esc(COPY.separator));
  const [before = "", after = ""] = w.head.split("{list}");
  const classes = present.map((x) => ` am-${x.replaceAll("_", "-")}`).join("");
  return `<span class="pcard__sub pcard__amen${classes}">${esc(before)}${words}${esc(after)}</span>`;
}

/** The chips over a list: one per amenity a listed site states, in vocabulary order; "" when none does. */
export function amenityChipsHtml(lang: Lang, sites: readonly unknown[]): string {
  const stated = new Set(sites.flatMap((s) => presentOf(s)));
  const offered = ORDER.filter((x) => stated.has(x)).slice(0, AMENITY_CHIPS_MAX);
  if (offered.length === 0) return "";
  const w = WORDS[lang];
  const chips = offered.map((x) => `<label class="chip"><input type="checkbox" value="${esc(x)}"> ${esc(w.yes[x])}</label>`).join("");
  return `<fieldset class="chips amchips"><legend>${esc(w.chips.legend)}</legend>${chips}<p>${esc(w.chips.hint)}</p></fieldset>`;
}
