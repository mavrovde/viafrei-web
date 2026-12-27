/** The tiles' own words: a share, a figure's age, a string with slots, a linked name. */
import { esc } from "@viafrei/design";
import { nameHtml } from "../../shared/html.js";
import { duration } from "../../shared/moments.js";
import type { Lang } from "../../site/pages.js";
import { tt, type TileKey } from "../copy.js";
import type { NowSeen } from "../../shared/answer-meta.js";
import { JUST_NOW_S } from "./rules.js";

/** A share as the tiles print it: the number, a space, the per-cent sign. */
export const percent = (n: number): string => `${String(n)} %`;

/** How long ago the figure was seen. */
export function ageWords(lang: Lang, seen: NowSeen): string {
  if (seen.ageS === null) return tt(lang, "tile.never");
  if (seen.ageS < JUST_NOW_S) return tt(lang, "tile.justNow");
  return tt(lang, "tile.ago", { d: duration(lang, seen.ageS) });
}

/** A tile string with HTML slots: the words escaped, each slot put in as it is. */
export function fillTile(lang: Lang, key: TileKey, slots: Readonly<Record<string, string>>, vars: Readonly<Record<string, string | number>> = {}): string {
  const keys = Object.keys(slots);
  let out: string = esc(tt(lang, key, { ...vars, ...Object.fromEntries(keys.map((k, i) => [k, `\u0000${i}\u0000`])) }));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${i}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/** A name, linked where it has a page. */
export const nameLink = (n: string, href: string | null): string => (href === null ? nameHtml(n) : `<a href="${esc(href)}" translate="no">${esc(n)}</a>`);
