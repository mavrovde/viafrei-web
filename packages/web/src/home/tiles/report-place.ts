/** Where a report is, in words: the publisher's own in German, only what is structured in another language. */
import { esc } from "@viafrei/design";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { tt, type TileKey } from "../copy.js";
import type { NowPlace } from "../germany-now.js";
import { junctionOf, noteOf, type Junction, type JunctionKind } from "../report-text.js";
import { endsOf, exitHref, isName, sectionOf } from "./report-ends.js";
import { AT_JUNCTION_MAX_M } from "./rules.js";
import { fillTile, nameLink } from "./words.js";

function junctionPhrase(lang: Lang, j: Junction, href: string | null): string {
  if (j.kind === null) return nameLink(j.name, href);
  return fillTile(lang, j.kind === "exit" ? "where.exit" : "where.interchange", { n: nameLink(j.name, href) });
}

/** The place's markup; `omitted` when a German text of it is left out. */
type PlaceHtml = { readonly html: string | null; readonly omitted: boolean };

/** A section "AS A - AS B": its two ends, each linked to its exit page; omitted when an end is no name. */
function sectionPlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  const ends = sectionOf(place.text ?? "");
  return ends === null ? { html: null, omitted: true } : { html: ends.map((e, i) => junctionPhrase(lang, e, exitHref(lang, road, place, i))).join(" – "), omitted: false };
}

/** A note "AS A (aus Richtung B)": the junction coming from or going to the other place; omitted when either is no name. */
function notePlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  const n = noteOf(place.text ?? "");
  const other = n === null ? "" : (n.from ?? n.to ?? "");
  if (n === null || !isName(n.junction.name) || !isName(other)) return { html: null, omitted: true };
  const j = junctionPhrase(lang, n.junction, exitHref(lang, road, place, 0));
  // a note names its other place coming from it ("aus Richtung") or going to it ("in Richtung"), never neither
  return { html: fillTile(lang, n.from === null ? "where.goingTo" : "where.comingFrom", { j, x: nameHtml(other) }), omitted: false };
}

/** The phrase of a junction the report is at or near, by its kind. */
function junctionKey(kind: JunctionKind, at: boolean): TileKey {
  if (kind === "exit") return at ? "where.atExit" : "where.nearExit";
  return at ? "where.atInterchange" : "where.nearInterchange";
}

/** At or near a junction, with its distance in km. */
function junctionPlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  if (place.name === null || place.metres === null) return { html: null, omitted: false };
  const j = junctionOf(place.name);
  const at = place.metres <= AT_JUNCTION_MAX_M;
  const km = Math.round(place.metres / 1000);
  const n = nameLink(j.name, exitHref(lang, road, place, 0));
  if (j.kind === null) return { html: at ? fillTile(lang, "where.atJunction", { j: n }) : fillTile(lang, "where.nearJunction", { j: n }, { km }), omitted: false };
  return { html: fillTile(lang, junctionKey(j.kind, at), { n }, { km }), omitted: false };
}

/** The place in a language other than German: only what is structured, never the publisher's German free text. */
export function structuredPlace(lang: Lang, place: NowPlace, road: string | null): PlaceHtml {
  switch (place.kind) {
    case "section":
      return sectionPlace(lang, place, road);
    case "note":
      return notePlace(lang, place, road);
    case "junction":
      return junctionPlace(lang, place, road);
    case "none":
      return { html: null, omitted: false };
  }
}

/** The German words of a place. */
function germanWords(place: NowPlace): string {
  if (place.kind === "section" || place.kind === "note") return place.text ?? "";
  if (place.kind !== "junction" || place.name === null || place.metres === null) return "";
  return place.metres <= AT_JUNCTION_MAX_M ? tt("de", "where.atJunction", { j: place.name }) : tt("de", "where.nearJunction", { km: Math.round(place.metres / 1000), j: place.name });
}

/** The German place: the publisher's words, each named end linked to its exit page where there is one. */
export function germanPlaceHtml(place: NowPlace, road: string | null): string {
  let out: string = esc(germanWords(place));
  let from = 0;
  endsOf(place).forEach((e, i) => {
    const href = exitHref("de", road, place, i);
    const name: string = esc(e.name);
    const at = out.indexOf(name, from);
    if (at < 0) return;
    if (href === null) {
      from = at + name.length;
      return;
    }
    const a = `<a href="${esc(href)}" translate="no">${name}</a>`;
    out = out.slice(0, at) + a + out.slice(at + name.length);
    from = at + a.length;
  });
  return out;
}
