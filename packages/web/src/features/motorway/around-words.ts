/** The around block's words (`copy/motorway-around.json`, the platform's own) and what fills them; every value is escaped here. */
import AROUND_COPY from "../../blocks/copy/motorway-around.json" with { type: "json" };
import { typedJunction } from "../../blocks/junction-name.js";
import { showsOriginal } from "../../i18n/original.js";
import { escQuoted } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import type { AroundJunction, Sense } from "./around.js";

type Copy = (typeof AROUND_COPY.langs)["de"];

export const COPY = AROUND_COPY.langs as Readonly<Record<Lang, Copy>>;

export type AroundHow = "browser" | "ip" | "manual" | "saved";

/** The view the block is written for: how the position was found, the radius asked, and what the lists below follow. */
export type AroundView = {
  readonly how: AroundHow;
  readonly radius: { readonly km: number; readonly fallback: boolean };
  readonly dir?: Sense | null;
  readonly chosen?: { readonly lo: number; readonly hi: number } | null;
  readonly mainFollows?: boolean;
  /**
   * #901 review 2: the radius holds no junction, so the lists below are the whole road's — the page's own, which the
   * island puts back (no main read: the whole-road main drawn with the position is Release B).
   */
  readonly wholeShown?: boolean;
  readonly chosenInside?: boolean;
  readonly reset?: boolean;
  /** The live reports could not be read now (the answer is stale or partial). */
  readonly liveUnavailable?: boolean;
};

/** The platform's `fillCopy`: every `{name}` filled, a missing one an error (a template without its value is a bug). */
export function fillCopy(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new Error(`motorway-around: '${template}' needs {${name}} and none was given`);
    return String(v);
  });
}

/** A template with HTML slots: the words escaped, the slots put in as given. */
export const fillHtml = (t: string, vars: Record<string, string | number>, html: Record<string, string>): string => {
  let s = escQuoted(fillCopy(t, { ...vars, ...Object.fromEntries(Object.keys(html).map((k, n) => [k, `\u0000${String(n)}`])) }));
  Object.values(html).forEach((h, n) => (s = s.replace(`\u0000${String(n)}`, () => h)));
  return s;
};

export const nameHtml = (n: string): string => `<span translate="no">${escQuoted(n)}</span>`;

/** A junction as the page names it: "AS Kassel-Nord" on the German page, the junction word in the page's language elsewhere. */
export function junctionHtml(lang: Lang, j: Pick<AroundJunction, "type" | "name">): string {
  // the API names a junction whole, as the LCL signs it ("AS Düren"): the type is said once, never "AS AS Düren"
  const name = typedJunction(j.name)?.name ?? j.name;
  if (showsOriginal(lang)) return nameHtml(`${j.type} ${name}`);
  const c = COPY[lang];
  return escQuoted(j.type === "AS" ? c.exit : c.interchange).replace("{n}", () => nameHtml(name));
}

/** The same words without markup, from the junction's values (an SVG text, a mark's label): escaped where written. */
export function junctionText(lang: Lang, j: Pick<AroundJunction, "type" | "name">): string {
  const name = typedJunction(j.name)?.name ?? j.name;
  if (showsOriginal(lang)) return `${j.type} ${name}`;
  const c = COPY[lang];
  return (j.type === "AS" ? c.exit : c.interchange).replace("{n}", () => name);
}

/** A junction with its number, as the position's divider names it (today's `junctionNamed`): "AS Düren (5)". */
export const junctionNumberedHtml = (lang: Lang, j: Pick<AroundJunction, "type" | "name" | "no">): string =>
  `${junctionHtml(lang, j)}${j.no === null || j.no === "" ? "" : ` (${nameHtml(j.no)})`}`;

/** The legend line of the position: chosen by the key it was asked with, never by `how`. */
export function youLegendHtml(lang: Lang, how: AroundHow, picked: boolean): string {
  const c = COPY[lang].around;
  const text = picked ? c.chosenLabel : how === "browser" ? `${c.youLabel} (${c.howExact})` : how === "ip" ? `${c.youLabel} (${c.howIp})` : c.youLabel;
  return `<p class="mwa__legend"><span class="mw-key mw-key--you${how === "ip" ? " mw-key--youarea" : ""}" aria-hidden="true"></span>${escQuoted(text)}</p>`;
}
