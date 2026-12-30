/**
 * The short name of a publisher, read off its credit line (#1120's short-name rule): what a card names beside its one
 * line of sources is made of it, never typed by hand.
 */
import { dropDelimited } from "./scan.js";

const ENTITIES: Readonly<Record<string, string>> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'" };
/** A block's visible text: tags dropped, the five entities `safe` writes read back. */
export function textOf(html: string): string {
  // the tags dropped in one pass (`/<[^>]*>/g`, linear): the result is TEXT, entities read back, escaped by every caller
  return dropDelimited(html, "<", ">")
    .replace(/&(?:amp|lt|gt|quot|#39|#x27);/gu, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/gu, " ")
    .trim();
}

/** Where a clause after the provider begins: a route, a licence, a dataset, a dash. */
const CLAUSES = [" · ", " via ", ", ", "; ", " (", " — ", " – ", " - "];

/**
 * Where a sentence ends: ". " after a plain word of four letters or more. "Deutscher Wetterdienst. Datenquelle: …" ends
 * at the institute; "DELFI e.V. via", "Ampeco Ltd. (EDRI)", "Road B.V. (…)", "Grid & Co. GmbH" do not end at the dot.
 */
function sentenceEnd(s: string): number {
  // `/(\S+)\. /g` matches only where a word begins, as the word less its final dot when a space follows: read word by
  // word (linear) rather than letting the expression restart inside every word (quadratic on a long one)
  for (const m of s.matchAll(/\S+/gu)) {
    const end = m.index + m[0].length - 1;
    if (m[0].length >= 2 && s[end] === "." && s[end + 1] === " " && /^\p{L}{4,}$/u.test(m[0].slice(0, -1))) return end;
  }
  return -1;
}

/**
 * A credit line's provider, short: the register's text after its topic ("Ladepunkte: ") up to the first licence,
 * dataset or route clause or the end of a sentence. A label before a second colon ("Datenquelle: dl-de/by-2-0:
 * Landeshauptstadt München – …") is passed over too. "Fahrplandaten: DELFI e.V., CC BY 4.0, bearbeitet" is "DELFI e.V.";
 * "Verwaltungseinheiten: © BKG (2026) dl-de/by-2-0, …" is "© BKG". The name is never shortened inside itself: a long
 * one ("Landesbetrieb Straßenbau und Verkehr Schleswig-Holstein") is shown whole.
 */
export function shortSource(text: string): string {
  const colon = text.indexOf(": ");
  let tail = colon >= 0 && colon < 80 ? text.slice(colon + 2) : text;
  let head = tail;
  for (let i = 0; i < 4; i++) {
    const cut = Math.min(...[...CLAUSES.map((c) => tail.indexOf(c)), sentenceEnd(tail)].filter((n) => n > 0), tail.length);
    head = tail.slice(0, cut).trim();
    const inner = head.indexOf(": ");
    if (inner < 0) break;
    tail = tail.slice(inner + 2);
  }
  // never cut: "Landesbetrieb Straßenbau und Verkehr…" names no Land, and a DL-DE BY / GeoNutzV provider must be named
  // in view (#1120 ruling) — a long name wraps on a phone instead
  return head;
}
