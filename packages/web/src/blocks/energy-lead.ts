/**
 * The lead of a charging site's and of a fuel station's page (viafrei-web#358): what a driver wants to know of this one
 * site and what lastingly holds: what it offers, when it is open, its address, its town and Land, the nearest junction.
 * What is reported now (free points, prices) stands beside it with its time.
 */
import { esc } from "@viafrei/design";
import { nameHtml } from "../shared/html.js";
import type { Lang } from "../site/pages.js";
import { BLOCKS_COPY } from "./copy.js";
import { leadHtml, listSentence } from "./lead.js";
import { junctionSentence, whereSentence } from "./where-lead.js";
import type { Whereabouts } from "./whereabouts.js";

type EnergyFacts = { /** Sentences of what it offers. */ readonly offer: readonly string[]; readonly wholeDay: boolean; /** The names the heading left out, then the address, as on an envelope. */ readonly address: readonly (string | null)[] };

export function energyLead(lang: Lang, s: EnergyFacts, w: Whereabouts): string {
  const address = [...new Set(s.address.filter((x) => x !== null))];
  return leadHtml([
    ...s.offer,
    s.wholeDay ? `${esc(BLOCKS_COPY[lang].energy.wholeDay)}.` : "",
    listSentence(lang, "address", address.length === 0 ? [] : [nameHtml(address.join(", "))]),
    whereSentence(lang, w),
    junctionSentence(lang, w),
  ]);
}

/** The families of the places a lead names, each credited with the page. */
export const familiesOf = (w: Whereabouts): readonly (string | null)[] => [w.town?.family ?? null, w.land?.family ?? null, w.exit?.family ?? null];
