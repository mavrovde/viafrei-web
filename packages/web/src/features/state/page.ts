/** A Land page from its reads: the first block (`#page-first` with its lead, lifted under the H1 by `liftPlaceFirst`) and the cards. */
import type { Lang } from "../../site/pages.js";
import { citiesCard, elsewhereCard, factsCard, fuelCard, placesCard } from "./facts.js";
import { stateFirstHtml } from "./first.js";
import { mapCard } from "./map.js";
import { railCard } from "./rail.js";
import type { StateReads } from "./read.js";
import { trafficCard } from "./traffic.js";
import { weatherCard } from "./warnings.js";

/** The page of the Land with this code (`stateCodeOf`). */
export const renderStatePage = (lang: Lang, code: string, reads: StateReads, now: Date): string =>
  `<section class="statepage" id="statepage">` +
  stateFirstHtml(lang, code, reads, now) +
  mapCard(lang, code, reads) +
  trafficCard(lang, code, reads, now) +
  railCard(lang, code, reads, now) +
  weatherCard(lang, code, reads.weather, now) +
  elsewhereCard(lang) +
  fuelCard(lang) +
  citiesCard(lang, reads.facts) +
  placesCard(lang, code, reads.places, reads.facts) +
  factsCard(lang, code, reads.facts) +
  `</section>`;
