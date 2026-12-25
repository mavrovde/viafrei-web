/**
 * The words of a traffic report the home tiles read: a junction ("AS Allershausen (A 9)"), a direction note
 * ("AS Allershausen (aus Richtung München) nach A 9"), a section ("AS A - AS B"), a roadworks phrase and an Autobahn
 * warning's heading. Each is a plain scan that reads a character once, so no text can make it slow; each matches
 * exactly what the main app's expression matched.
 */
import { hasLineTerminator, isDash, isDigit, isLineTerminator, isSpace, runEnd, runStart, trimEndWhere } from "../lib/text-scan.js";

export type JunctionKind = "exit" | "interchange";
export type Junction = { readonly kind: JunctionKind | null; readonly name: string };

const JUNCTION_CODES: ReadonlySet<string> = new Set(["AS", "AK", "AD"]);
const junctionKind = (code: string): JunctionKind => (code === "AS" ? "exit" : "interchange");

/** Where a trailing road note " (A 9)" starts, the white space before it included; -1 when the text has none. */
function roadNoteStart(t: string): number {
  if (!t.endsWith(")")) return -1;
  const close = t.length - 1;
  let at = runStart(t, close, isDigit);
  if (at === close) return -1;
  if (isSpace(t[at - 1])) at--;
  if (t[at - 1] !== "A" || t[at - 2] !== "(") return -1;
  const start = runStart(t, at - 2, isSpace);
  return start === at - 2 ? -1 : start;
}

/** "AS Allershausen" → an exit named Allershausen (the main app's `junctionOf`); a road note " (A 9)" is dropped. */
export function junctionOf(name: string): Junction {
  const t = name.trim();
  const code = t.slice(0, 2);
  const nameStart = runEnd(t, 2, isSpace);
  const note = roadNoteStart(t);
  if (JUNCTION_CODES.has(code) && nameStart > 2) {
    const body = t.slice(nameStart, note > nameStart ? note : t.length);
    // a name is one line
    if (!hasLineTerminator(body)) return { kind: junctionKind(code), name: body.trim() };
  }
  return { kind: null, name: note < 0 ? t : t.slice(0, note) };
}

/** Whether what follows a note's ")" is nothing or " nach A 9". */
function isRoadTail(rest: string): boolean {
  if (rest === "") return true;
  const nach = runEnd(rest, 0, isSpace);
  if (nach === 0 || !rest.startsWith("nach", nach)) return false;
  const a = runEnd(rest, nach + 4, isSpace);
  if (a === nach + 4 || rest[a] !== "A") return false;
  const digits = isSpace(rest[a + 1]) ? a + 2 : a + 1;
  return digits < rest.length && runEnd(rest, digits, isDigit) === rest.length;
}

const NOTE_WAYS = ["aus", "in"] as const;
/** "AS Allershausen (aus Richtung München) nach A 9": the junction, and where the traffic comes from or goes to. */
export function noteOf(text: string): { readonly junction: Junction; readonly from: string | null; readonly to: string | null } | null {
  const t = text.trim();
  const open = t.indexOf("(");
  const head = t.slice(0, Math.max(0, open));
  const way = NOTE_WAYS.find((w) => t.startsWith(`${w} Richtung `, open + 1));
  if (head === "" || head.includes(")") || way === undefined) return null;
  const otherStart = open + 1 + way.length + " Richtung ".length;
  const close = t.indexOf(")", otherStart);
  if (close < 0 || t.slice(otherStart, close).includes("(") || !isRoadTail(t.slice(close + 1))) return null;
  const code = head.slice(0, 2);
  const coded = JUNCTION_CODES.has(code) && head.length >= 4 && isSpace(head[2]);
  const name = (coded ? head.slice(2) : head).trim();
  const other = t.slice(otherStart, close).trim();
  if (name === "" || other === "") return null;
  return { junction: { kind: coded ? junctionKind(code) : null, name }, from: way === "aus" ? other : null, to: way === "in" ? other : null };
}

/** The German word between a road's start and its destination ("Saarbrücken Richtung Trier"), which a page says in its own language. */
export const TOWARD = /(?:^|\s)(?:Fahrtr|R)ichtung\s+/u;
const BOTH_WAYS = /beide[nr]?\s(?:Fahrtr|R)ichtungen/iu;
/**
 * Which way a publisher's direction names, without its German words: `both` for "beide Richtungen" and for two
 * destinations each with the word ("Richtung Köln und Richtung Bonn"), else the destination, "Trier" of "Saarbrücken
 * Richtung Trier" (two under one word parted by a slash); null for none.
 */
export function wayOf(direction: string | null | undefined): { readonly both: boolean; readonly to: string } | null {
  const text = (direction ?? "").trim();
  const parts = text.split(TOWARD);
  if (BOTH_WAYS.test(text) || parts.length > 2) return { both: true, to: "" };
  const to = (parts.at(-1) ?? "").split(/\s(?:und|oder|sowie|bzw\.)\s/u).map((x) => x.trim()).join(" / ");
  return to === "" ? null : { both: false, to };
}

/** The text cut at each dash with white space on both sides, that white space dropped; read once. */
export function splitAtSpacedDashes(text: string): string[] {
  const parts: string[] = [];
  let from = 0;
  let i = 0;
  while (i < text.length) {
    const dash = isDash(text[i]);
    const start = dash ? runStart(text, i, isSpace, from) : i;
    const end = dash ? runEnd(text, i + 1, isSpace) : i + 1;
    if (start < i && end > i + 1) {
      parts.push(text.slice(from, start));
      from = end;
      i = end;
    } else i++;
  }
  parts.push(text.slice(from));
  return parts;
}

const isNormEdge = (ch: string | undefined): boolean => ch !== undefined && (isSpace(ch) || ".,;:-–—".includes(ch));
/** A roadworks phrase as the glossary keys it: lower case, no leading dash or trailing punctuation, single spaces. */
export const normPhrase = (t: string): string => trimEndWhere(t.toLowerCase().replace(/^[\s\-–—]+/u, ""), isNormEdge).replace(/\s+/gu, " ");

/** An Autobahn warning's heading: what follows "->" in its subtitle. */
export function autobahnHeading(subtitle: string | null): string | null {
  const s = subtitle ?? "";
  const last = runStart(s, s.length, isSpace);
  // the last line terminator before the heading's end: a heading is one line
  const terminator = runStart(s, last, (ch) => !isLineTerminator(ch)) - 1;
  for (let at = s.indexOf("->"); at >= 0; at = s.indexOf("->", at + 1)) {
    const from = runEnd(s, at + 2, isSpace);
    if (from === s.length) {
      // only white space follows: its last character that is not a line terminator stands as the heading
      const one = runStart(s, s.length, isLineTerminator, at + 2) - 1;
      return one >= at + 2 ? s.charAt(one) : null;
    }
    if (terminator < from) return s.slice(from, last);
  }
  return null;
}
