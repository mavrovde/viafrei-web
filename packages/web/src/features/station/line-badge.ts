/** A line as a badge: its name as its sign reads it, in the route's own colour where a text reads on it, else in its mode's. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";
import type { TravelMode } from "./travel-mode.js";

/** The two inks a feed colour may carry its line name in: `--on-line` and `--on-line-ink` of the tokens. */
const LINE_INK = { light: "#ffffff", dark: "#131a24" } as const;
/** WCAG's text floor, the one `web-contrast.mjs` applies. */
const LINE_CONTRAST_MIN = 4.5;
export type LineColour = { readonly bg: string; readonly ink: "light" | "dark" };
const channel = (c: number): number => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminanceOf = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
const contrastOf = (a: string, b: string): number => {
  const [hi, lo] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
const hexOf = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  const m = /^#?([0-9a-f]{6})$/iu.exec(raw.trim());
  return m === null ? null : `#${m[1]!.toLowerCase()}`;
};
/**
 * The route's own colour (prod 0.11.7's `lineColourOf`), when it is a six-digit colour and white or ink reaches 4.5:1
 * on it; null otherwise: the badge then takes its mode's token, never a colour that fails. The line name is written in
 * the ink the route's text colour names (`text`: the ink nearer to it, white for a light text colour, ink for a dark
 * one) when that ink reaches 4.5:1, else in the better of the two (no fill reads 4.5:1 with both inks, so a text colour
 * that would not read never wins). The page allows no inline style: the text takes one of the two ink tokens, never
 * the feed's exact text colour.
 */
export function lineColourOf(raw: unknown, text: unknown = null): LineColour | null {
  const bg = hexOf(raw);
  if (bg === null) return null;
  const light = contrastOf(bg, LINE_INK.light);
  const dark = contrastOf(bg, LINE_INK.dark);
  if (Math.max(light, dark) < LINE_CONTRAST_MIN) return null;
  const fg = hexOf(text);
  const named: "light" | "dark" | null = fg === null ? null : contrastOf(fg, LINE_INK.light) <= contrastOf(fg, LINE_INK.dark) ? "light" : "dark";
  if (named !== null && (named === "light" ? light : dark) >= LINE_CONTRAST_MIN) return { bg, ink: named };
  return { bg, ink: light >= dark ? "light" : "dark" };
}

/** The line as a badge, keyed on its mode. */
export function lineBadge(line: string, mode: TravelMode, colour: LineColour | null = null): string {
  const name = `<span class="pcard__badgetext" translate="no">${esc(line)}</span>`;
  if (colour === null) return `<span class="pcard__badge" data-mode="${mode}">${name}</span>`;
  // the line's own colour as an SVG fill, so a forced-colours page drops it (`.pcard__badgebg`) and keeps the outline
  return (
    `<span class="pcard__badge pcard__badge--own pcard__badge--${colour.ink}" data-mode="${mode}">` +
    `<svg class="pcard__badgebg" aria-hidden="true" focusable="false" viewBox="0 0 1 1" preserveAspectRatio="none"><rect width="1" height="1" fill="${colour.bg}"/></svg>${name}</span>`
  );
}

/** The modes whose sign puts the mode word before the line's name; a train (and its replacement bus) keeps its line. */
const SIGNED_MODES = { subway: "subway", tram: "tram", bus: "bus" } as const;
/** The words a line's own name may start with that already say its mode, besides the page's word for it. */
const SIGN_WORDS: Readonly<Record<keyof typeof SIGNED_MODES, readonly string[]>> = { subway: ["U-Bahn"], tram: ["Tram", "STR", "Straßenbahn"], bus: ["Bus"] };

/**
 * A row's line as a person reads the sign (the main app's station board `lineHtml`, owner 2026-10-26: "U2", "U5",
 * "Tram M4"): the mode word in the page's language before a U-Bahn, tram or bus name that does not already say it
 * ("Straßenbahn 16", "Bus 3A"); a name already starting with its mode's word ("Bus 3A", "Tram 16", "STR 16") or with
 * "U" and a number, and any train, keep the line as given.
 */
export function signedLine(lang: Lang, line: string, mode: TravelMode): string {
  const name = line.trim();
  const word = mode in SIGNED_MODES ? SIGNED_MODES[mode as keyof typeof SIGNED_MODES] : null;
  if (word === null || /^U\s?\d/u.test(name)) return name;
  const said = BLOCKS_COPY[lang].place.stations.mode[word];
  // a name already starting with its mode's word (the page's, or the sign's own: "Bus 3A", "Tram 16", "STR 16") is the sign
  const lower = name.toLocaleLowerCase(lang);
  const says = [said, ...SIGN_WORDS[word]].some((x) => {
    const w = x.toLocaleLowerCase(lang);
    return lower.startsWith(w) && /^(?:$|[\s\d-])/u.test(lower.slice(w.length));
  });
  return says ? name : `${said} ${name}`;
}
