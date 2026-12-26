/** The facts a charging page lists, as data: the address, the operator, the town, the Land and the nearest junction, each with its page where one exists. */
import { landNameOf } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { Whereabouts } from "../../blocks/whereabouts.js";
import { motorwayExitPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { exitSlug } from "../../site/slug.js";
import { statePath, STATES } from "../../site/states.js";
import type { Site } from "./site.js";

type Fact = {
  readonly label: string;
  /** What the source names; null: it names nothing, said as a dash. */
  readonly name: string | null;
  readonly href: string | null;
  readonly metres: number | null;
  /** The family of the place it names, credited with the page; null for the site's own. */
  readonly family: string | null;
};

export function chargingFacts(lang: Lang, s: Site, w: Whereabouts, address: string | null): readonly Fact[] {
  const e = BLOCKS_COPY[lang].energy;
  const own = { href: null, metres: null, family: null };
  const facts: Fact[] = [{ label: e.address, name: address, ...own }];
  if (s.operator !== null) facts.push({ label: e.operator, name: s.operator, ...own });
  if (w.town !== null) facts.push({ label: e.town, name: w.town.name, href: w.town.slug === null ? null : placePath(lang, w.town.slug), metres: null, family: w.town.family });
  const land = w.land === null ? undefined : STATES[Number(w.land.code) - 1];
  const landName = w.land === null ? null : landNameOf(lang, w.land.code);
  if (land !== undefined && landName !== null) facts.push({ label: e.land, name: landName, href: statePath(lang, land.slug), metres: null, family: w.land?.family ?? null });
  if (w.exit !== null) {
    const { road, number, name, metres, family } = w.exit;
    facts.push({ label: e.exit, name: `${road} ${number === null ? "" : `${number} `}${name}`, href: motorwayExitPath(lang, road, exitSlug({ no: number, name })), metres, family });
  }
  return facts;
}
