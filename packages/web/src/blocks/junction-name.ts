/**
 * A junction the API names whole ("AS Köln-Mülheim", "AK Köln-Ost", a section "AK A – AS B") as a page shows it (#449,
 * one language per page; today's `junctionHtml`): the German page names it as written; every other page says the
 * junction type in its own words around the bare name, so "AS", "AK" and "AD" never stand on a translated page. A name
 * with no type word is shown as it is. A leaf: the junction words only (`copy/motorway-around.json`).
 */
import { esc } from "@viafrei/design";
import AROUND_COPY from "./copy/motorway-around.json" with { type: "json" };
import type { Lang } from "../site/pages.js";

const WORDS = AROUND_COPY.langs as Readonly<Record<Lang, { readonly exit: string; readonly interchange: string }>>;
const nameHtml = (n: string): string => `<span translate="no">${esc(n)}</span>`;
/** The type word before the name, as the Location Code List writes it ("AS Kassel-Nord", "AD. Hamburg-Ost"), or after it ("Köln-Ost AK"). */
const TYPED = /^(?:(AS|AK|AD)\.?\s+(.+)|(.+?)\s+(AS|AK|AD)\.?)$/u;

/** The type and the bare name of a junction named whole, or null when it carries no type word. */
export function typedJunction(full: string): { readonly type: "AS" | "AK" | "AD"; readonly name: string } | null {
  const m = TYPED.exec(full.trim());
  if (m === null) return null;
  return { type: (m[1] ?? m[4]) as "AS" | "AK" | "AD", name: (m[2] ?? m[3] ?? "").trim() };
}

/** The type word of a junction kind as the Location Code List writes it (0.11.7's junction `type`). */
const KIND_TYPE: Readonly<Record<string, "AS" | "AK" | "AD">> = { junction: "AS", interchange: "AK", triangle: "AD" };

/**
 * A junction named whole from the API's bare name and its kind ("Falkensee", junction → "AS Falkensee"), as 0.11.7's
 * `junctionHtml(lang, type, name)` joined them; a name that already carries its type word, or a kind with none, as it is.
 */
export function wholeJunction(j: { readonly name: string; readonly kind?: string | null }): string {
  const t = j.kind === undefined || j.kind === null ? undefined : KIND_TYPE[j.kind];
  return t === undefined || j.name.trim() === "" || typedJunction(j.name) !== null ? j.name : `${t} ${j.name.trim()}`;
}

/** One junction named whole, in the page's words (see the file's head). */
export function junctionNameHtml(lang: Lang, full: string): string {
  const t = lang === "de" ? null : typedJunction(full);
  if (t === null || t.name === "") return nameHtml(full);
  return esc(t.type === "AS" ? WORDS[lang].exit : WORDS[lang].interchange).replace("{n}", () => nameHtml(t.name));
}

/**
 * One junction named whole and linked, as today's `junctionLinkHtml`: the name itself is the link, `translate="no"`, and
 * the type word in the page's words stands around it.
 */
export function junctionLinkHtml(lang: Lang, full: string, href: string): string {
  const h = junctionNameHtml(lang, full);
  const open = '<span translate="no">';
  const i = h.indexOf(open);
  const j = h.indexOf("</span>", i);
  return `${h.slice(0, i)}<a href="${esc(href)}" translate="no">${h.slice(i + open.length, j)}</a>${h.slice(j + "</span>".length)}`;
}

/** A section between two junctions ("AK A – AS B"), each end named by {@link junctionNameHtml}. */
export function sectionNameHtml(lang: Lang, full: string): string {
  const ends = full.split(/\s+[–-]\s+/u);
  return ends.length === 2 ? `${junctionNameHtml(lang, ends[0]!)} – ${junctionNameHtml(lang, ends[1]!)}` : junctionNameHtml(lang, full);
}

/** The words of a junction named whole, without markup (an SVG title, an `aria-label`). */
export const junctionNameText = (lang: Lang, full: string): string => junctionNameHtml(lang, full).replace(/<[^>]*>/gu, "").replace(/&amp;/gu, "&").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&quot;/gu, '"').replace(/&#39;/gu, "'");
