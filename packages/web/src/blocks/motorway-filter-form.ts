/**
 * The road's stretch-and-direction form (#892, M30; the digest's `filterHtml`, which prod 0.11.7's motorway pages carry):
 * a GET form to the bare road page that works with no script. Its selects send junction SLUGS (`from`, `to`) and the
 * sense (`dir`); the shell answers the submission with a 303 to the stretch's own path (`lib/motorway-page.ts`). The
 * layer boxes (`layer`, with `f=1`) choose the cards; "Alle" and "Keine" are links that keep the address's stretch and
 * direction. The junctions are the API's (`/v1/motorways?road=`, `lib/motorway-choice.ts`), in the road's order, the
 * same rows as the route's strip.
 */
import { allNone, esc } from "@viafrei/design";
import { choiceJunctionsOf, routeSlugs, type ChoiceJunction, type MotorwayChoice } from "../lib/motorway-choice.js";
import { MOTORWAY_LAYERS } from "../lib/motorway.js";
import { motorwayPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import type { BlockRead } from "./common.js";
import { BLOCKS_COPY, fill } from "./copy.js";
import AROUND_COPY from "./copy/motorway-around.json" with { type: "json" };

/** The around block's words (the radius's shown line). */
const AROUND_WORDS = AROUND_COPY.langs as Readonly<Record<Lang, (typeof AROUND_COPY.langs)["de"]>>;

type Typed = "AS" | "AK" | "AD";
type FormJunction = ChoiceJunction & { readonly type: Typed | null };

const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;

/** A copy template with HTML slots: the template escaped, the slots as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>): string {
  const keys = Object.keys(slots);
  let out = String(esc(fill(template, Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`])))));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${String(i)}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/** The junction's sign (AS/AK/AD), from its name's prefix or else its kind; null when neither says. */
function typeOf(name: string | undefined, kind: string | undefined): Typed | null {
  const m = /^(AS|AK|AD)\s/u.exec(name ?? "");
  if (m !== null) return m[1] as Typed;
  return kind === "junction" ? "AS" : kind === "interchange" ? "AK" : kind === "triangle" ? "AD" : null;
}

/** The road's junctions for the form, in the road's order, each with its sign; null when the list names none. */
export function formJunctionsOf(list: BlockRead | null, road: string): readonly FormJunction[] | null {
  if (list === null) return null;
  const js = choiceJunctionsOf(list.data, road);
  if (js === null) return null;
  const row = (Array.isArray(list.data) ? (list.data as readonly unknown[]) : []).find((x) => typeof x === "object" && x !== null && (x as Record<string, unknown>)["road"] === road) as Record<string, unknown> | undefined;
  const raw = new Map((Array.isArray(row?.["exits"]) ? (row["exits"] as readonly Record<string, unknown>[]) : []).map((x) => [x["id"], x]));
  return js.map((j) => {
    const r = raw.get(j.id);
    return { ...j, type: typeOf(typeof r?.["name"] === "string" ? r["name"] : undefined, typeof r?.["kind"] === "string" ? r["kind"] : undefined) };
  });
}

/** Each junction's option label: its number and name, the sign added where two junctions would read alike (the digest's `junctionLabels`). */
export function junctionLabels(lang: Lang, js: readonly FormJunction[]): string[] {
  const plain = js.map((j) => (j.number === null ? j.name : `${j.number} ${j.name}`));
  const seen = new Map<string, number>();
  for (const l of plain) seen.set(l, (seen.get(l) ?? 0) + 1);
  const typed = BLOCKS_COPY[lang].mw.filter.typed;
  return js.map((j, i) => {
    const l = plain[i] ?? "";
    if ((seen.get(l) ?? 0) < 2 || j.type === null) return l;
    const named = fill(typed[j.type], { n: j.name });
    return j.number === null ? named : `${j.number} ${named}`;
  });
}

/** A junction with its sign, as the shown line names it ("AS Kempten"). */
const signedHtml = (lang: Lang, j: FormJunction): string => nameHtml(j.type === null ? j.name : fill(BLOCKS_COPY[lang].mw.filter.typed[j.type], { n: j.name }));

/** The "Alle" link alone (the line under a form sent with no layer): the address's stretch and direction, every layer. */
function allLinkOf(lang: Lang, road: string, kept: string): string {
  const c = BLOCKS_COPY[lang].mw.filter;
  return String(allNone({ all: { text: esc(c.all), label: esc(c.allLabel), hook: "motorway__layerall", href: `${motorwayPath(lang, road)}${kept}` } }));
}

/** "Alle · Keine" of the layer choice (#983), each named in full for a screen reader. */
function layerLinksOf(lang: Lang, road: string, kept: string): string {
  const c = BLOCKS_COPY[lang].mw.filter;
  const base = `${motorwayPath(lang, road)}${kept}`;
  return String(
    allNone({
      all: { text: esc(c.all), label: esc(c.allLabel), hook: "motorway__layerall", href: base },
      none: { text: esc(c.none), label: esc(c.noneLabel), hook: "motorway__layernone", href: `${base}?f=1` },
    }),
  );
}

/**
 * A render for the visitor's position (#890, #901 D12, #983; the digest's `filterHtml` with `radiusKm`): the main block
 * shows the radius's stretch, so the form lists the radius's junctions only (`within`, by junction id), its blank options
 * name where the radius begins and ends, it preselects only the address's own stretch inside the radius (`chosen`; never
 * one derived from the position, G5.3), the layer links keep the address's own path (`keptPath`), and the line under it
 * names the radius.
 */
export type FormRadius = {
  readonly km: number;
  readonly within: { readonly lo: string; readonly hi: string } | null;
  readonly chosen: { readonly lo: string; readonly hi: string } | null;
  readonly keptPath: string;
};

/**
 * The form: nothing for a road of fewer than two junctions. `chosen`: the address's choice (null on the bare page),
 * whose stretch is preselected and whose path the layer links keep; `layers`: the address's layer choice (null: every
 * layer); `variant`: a stretch, direction or layer page, which says under the form what it shows.
 */
export function motorwayFilterHtml(lang: Lang, road: string, js: readonly FormJunction[] | null, chosen: MotorwayChoice | null, layers: ReadonlySet<string> | null, variant: boolean, radius: FormRadius | null = null): string {
  if (js === null || js.length < 2) return "";
  const c = BLOCKS_COPY[lang].mw.filter;
  const { slugs } = routeSlugs(js);
  const at = (id: string): number | null => {
    const i = js.findIndex((j) => j.id === id);
    return i < 0 ? null : i;
  };
  const spanOf = (s: { readonly lo: string; readonly hi: string } | null): { readonly lo: number; readonly hi: number } | null => {
    const a = s === null ? null : at(s.lo);
    const b = s === null ? null : at(s.hi);
    return a === null || b === null ? null : { lo: Math.min(a, b), hi: Math.max(a, b) };
  };
  const within = radius === null ? null : spanOf(radius.within);
  const own = radius === null ? (chosen?.stretch ?? null) : spanOf(radius.chosen);
  const lo = own?.lo ?? null;
  const hi = own?.hi ?? null;
  const dir = chosen?.dir ?? null;
  const labels = junctionLabels(lang, js);
  // the junctions' names are names (`translate="no"` once on the select); the blank option is the page's own words
  const span = within ?? { lo: 0, hi: js.length - 1 };
  const blankOf = (blank: string, end: "a" | "b"): string => (within === null ? blank : fill(end === "a" ? c.radiusStart : c.radiusEnd, { [end]: labels[end === "a" ? within.lo : within.hi] ?? "" }));
  const opts = (sel: number | null, blank: string, end: "a" | "b"): string =>
    `<option value="" translate="yes">${esc(blankOf(blank, end))}</option>` +
    js.map((_j, i) => (i < span.lo || i > span.hi ? "" : `<option value="${esc(slugs[i] ?? "")}"${sel === i ? " selected" : ""}>${esc(labels[i] ?? "")}</option>`)).join("");
  const first = js[0]!;
  const last = js[js.length - 1]!;
  const radio = (v: string, label: string, on: boolean): string => `<label><input type="radio" name="dir" value="${v}"${on ? " checked" : ""}> ${label}</label>`;
  const boxes = MOTORWAY_LAYERS.map((l) => `<label class="chip"><input type="checkbox" name="layer" value="${l}"${layers === null || layers.has(l) ? " checked" : ""}> ${esc(c.layer[l])}</label>`).join("");
  const kept = radius === null ? (chosen?.path ?? "") : radius.keptPath;
  const stretch = chosen?.stretch ?? null;
  const a = stretch === null ? undefined : js[stretch.lo];
  const b = stretch === null ? undefined : js[stretch.hi];
  const shownParts = [
    a === undefined || b === undefined
      ? null
      : radius === null
        ? fillHtml(c.shown, { a: signedHtml(lang, a), b: signedHtml(lang, b) })
        : a === b
          ? fillHtml(AROUND_WORDS[lang].around.shownRadiusOne, { r: String(radius.km), a: signedHtml(lang, a) })
          : fillHtml(AROUND_WORDS[lang].around.shownRadius, { r: String(radius.km), a: signedHtml(lang, a), b: signedHtml(lang, b) }),
    dir === null ? null : fillHtml(c.shownDir, { name: nameHtml((dir === "pos" ? last : first).name) }),
  ].filter((x): x is string => x !== null);
  const shown = !variant ? "" : `<p class="motorway__shown">${shownParts.join(" · ")}${dir === null ? "" : ` <span class="motorway__note">${esc(c.noDirection)}</span>`}</p>`;
  return (
    `<form class="motorway__filter" method="get" action="${esc(motorwayPath(lang, road))}">` +
    `<fieldset><legend>${esc(c.head)}</legend>` +
    `<label>${esc(c.from)} <select name="from" translate="no">${opts(lo, c.start, "a")}</select></label> ` +
    `<label>${esc(c.to)} <select name="to" translate="no">${opts(hi, c.end, "b")}</select></label>` +
    `<p class="motorway__radios"><span>${esc(c.dir)}:</span> ${radio("", esc(c.both), dir === null)} ${radio("pos", fillHtml(c.towards, { name: nameHtml(last.name) }), dir === "pos")} ${radio("neg", fillHtml(c.towards, { name: nameHtml(first.name) }), dir === "neg")}</p>` +
    `<fieldset class="motorway__layers"><legend>${esc(c.layers)}</legend>${boxes}<input type="hidden" name="f" value="1"> ${layerLinksOf(lang, road, kept)}</fieldset>` +
    `<p><noscript><button type="submit">${esc(c.apply)}</button></noscript> <a href="${esc(motorwayPath(lang, road))}">${esc(c.whole)}</a></p>` +
    `</fieldset></form>` +
    shown +
    // a sent form with no layer ticked says so, with its own way out ("Alle" on the same stretch and direction)
    (layers !== null && layers.size === 0 ? `<p class="motorway__none motorway__nolayer">${esc(c.noLayer)} ${allLinkOf(lang, road, kept)}</p>` : "")
  );
}
