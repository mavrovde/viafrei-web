/** The sixteen Länder by their official code (01 to 16, `STATES` in their order), by their slug and by name. */
import { landNameOf } from "@viafrei/design";
import type { Lang } from "../../site/pages.js";
import { STATES, statePath } from "../../site/states.js";

/** Every Land with its code. */
export const LANDS: readonly { readonly code: string; readonly slug: string }[] = STATES.map((s, i) => ({ code: String(i + 1).padStart(2, "0"), slug: s.slug }));

/** A Land's official code from its slug; null for no Land. */
export const stateCodeOf = (slug: string): string | null => LANDS.find((l) => l.slug === slug)?.code ?? null;

/** The page of the Land with this code; null for no Land. */
export function landPath(lang: Lang, code: string): string | null {
  const land = LANDS.find((l) => l.code === code);
  return land === undefined ? null : statePath(lang, land.slug);
}

/** The Land's name in the page's language. */
export const landName = (lang: Lang, code: string): string => landNameOf(lang, code) ?? code;

const CITY_STATES: ReadonlySet<string> = new Set(["02", "04", "11"]);
/** Whether the Land is a town (or two) of its own, whose facts name no capital. */
export const isCityState = (code: string): boolean => CITY_STATES.has(code);
