/** A condition in OpenStreetMap's notation, "no @ (stay < 2 hours)", with its word and a stated length of stay in the page's words. */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";

/** "2 hours", "3 days": in the largest unit that holds it whole. */
export function durationText(lang: Lang, minutes: number): string {
  const [n, unit] = minutes % 1440 === 0 ? [minutes / 1440, "day"] : minutes % 60 === 0 ? [minutes / 60, "hour"] : [minutes, "minute"];
  return numberFormat(TAGS[lang], { style: "unit", unit, unitDisplay: "long" }).format(n);
}

const PART = /([a-z_]+) ?@ ?(?:\(([^()]+)\)|([^;()]+))(?:; ?|$)/gu;
const STAY = /^stay ?([<>]=?) ?(\d{1,4}) ?([mhd])[a-z]*$/u;
const MINUTES: Readonly<Record<string, number>> = { m: 1, h: 60, d: 1440 };

/** `word`: a value's words as markup, null for one the site has none for: then the condition stands as it was stated. */
export function conditionHtml(lang: Lang, stated: string, word: (value: string) => string | null): string {
  const text = stated.replace(/\s+/gu, " ").trim();
  const parts = [...text.matchAll(PART)];
  const said = parts.map(([, value = "", inside, plain]) => {
    const [name, when] = [word(value), (inside ?? plain ?? "").trim()];
    const [, sign, n, unit] = STAY.exec(when) ?? [];
    const cond = sign === undefined ? nameHtml(when) : esc(`${BLOCKS_COPY[lang].facts.stay} ${sign} ${durationText(lang, Number(n) * (MINUTES[unit ?? ""] ?? 1))}`);
    return name === null ? null : `${name}: ${cond}`;
  });
  const whole = parts.length > 0 && parts.map(([p]) => p).join("") === text;
  return whole && !said.includes(null) ? said.join(" · ") : nameHtml(text);
}
