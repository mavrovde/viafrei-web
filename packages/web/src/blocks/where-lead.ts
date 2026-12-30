/** Where an object lies, as the lead of its page says it: its town or the nearest one, its Land, the nearest junction (viafrei-web#358). */
import { esc } from "@viafrei/design";
import { fillHtml, nameHtml } from "../shared/html.js";
import { landName, LANDS } from "../shared/lands.js";
import { motorwayExitPath } from "../site/motorways.js";
import type { Lang } from "../site/pages.js";
import { placePath } from "../site/places.js";
import { exitSlug } from "../site/slug.js";
import { statePath } from "../site/states.js";
import { BLOCKS_COPY } from "./copy.js";
import { listSentence } from "./lead.js";
import { distanceText } from "./place-fuel.js";
import type { Whereabouts } from "./whereabouts.js";

/** A link whose words are a name. */
export const named = (href: string, name: string): string => `<a href="${esc(href)}" translate="no">${esc(name)}</a>`;

/** The town with its page and the Land; `land`: the Land's key where the object's own record states it. */
export function whereSentence(lang: Lang, w: Whereabouts, land: string | null = w.land?.code ?? null): string {
  const town = w.town === null ? [] : [w.town.slug === null ? nameHtml(w.town.name) : named(placePath(lang, w.town.slug), w.town.name)];
  const list = [...town, ...LANDS.filter((l) => l.code === land).map((l) => named(statePath(lang, l.slug), landName(lang, l.code)))];
  const c = BLOCKS_COPY[lang].lead;
  return list.length === 0 ? "" : fillHtml(w.town === null || w.town.inside ? c.town : c.nearTown, { list: list.join(", ") });
}

/** The nearest junction with its page and its distance. */
export function junctionSentence(lang: Lang, w: Whereabouts): string {
  if (w.exit === null) return "";
  const { road, number, name, metres } = w.exit;
  const label = `${road} ${number === null ? "" : `${number} `}${name}`;
  return listSentence(lang, "junction", [`${named(motorwayExitPath(lang, road, exitSlug({ no: number, name })), label)} (${esc(distanceText(lang, metres))})`]);
}
