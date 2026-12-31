/**
 * One charging site's page (viafrei-web#13) in the fragment contract `energyHeadOf` and `EnergyPage.astro` read: the root
 * carries the head (`data-h1`, `data-title`, `data-description`, `data-name`, `data-street`, `data-postcode`,
 * `data-city`), then the first block (the lamp, "2/4 frei" with the time of that status, what charging costs with the
 * date of its price, the lead of what lastingly holds, the map link), the table of every charge point, the live state,
 * the charging sites nearby and the sources with the Stand.
 *
 * The licence rules are the data steward's ruling: a charging page names no fuel station and carries no fuel datum.
 */
import { esc, PAGE_HEAD_COPY, raw, statusLine } from "@viafrei/design";
import { berlinWhenDay, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { pricesLine } from "../../blocks/charging-prices.js";
import { energyLead, familiesOf } from "../../blocks/energy-lead.js";
import { chargingHead as chargingSearchHead, chargingHeading, leftOut } from "../../blocks/heads.js";
import { type Whereabouts, whereaboutsOf } from "../../blocks/whereabouts.js";
import type { Attribution } from "../../shared/answer-meta.js";
import { momentText } from "../../shared/moments.js";
import { creditsOfSeveral, oncePerText, withNotesOf } from "../../shared/credit-lines.js";
import type { Lang } from "../../site/pages.js";
import { addressOf, streetLine } from "./address.js";
import { chargingStateHtml, leadSaysAlways, mapLinkOf, siteFacts } from "./block.js";
import { chargingFactsOf, headAttrs } from "./head.js";
import { nearHtml, nearShown } from "./near.js";
import { offerSentences } from "./offer.js";
import { pointsTable } from "./points.js";
import { currentOf, type Site, siteOf, type Tally, tallyOf } from "./site.js";
import { chargingLamp, currentAt } from "./status.js";

type ChargingReads = { readonly site: BlockRead; readonly slug: string; readonly location: BlockRead | null; readonly near: BlockRead | null };

/** The fragment; null when the site's answer names no site. */
export function renderChargingPage(lang: Lang, reads: ChargingReads, now: Date): string | null {
  const s = siteOf(reads.site.data);
  if (s === null) return null;
  const w = reads.location === null ? { town: null, land: null, exit: null } : whereaboutsOf(reads.location.data);
  const name = s.operator ?? s.name ?? (streetLine(s.street, null) ?? s.id);
  // the search head (`heads.ts`): the site's own record and static facts only — its own town, never the whereabouts'
  // (a read that can fail); a row naming no one is the page's noun, never its id
  const subject = { who: s.operator, own: s.name, street: streetLine(s.street, s.number), postcode: s.postcode, town: s.city };
  const facts = chargingFactsOf(lang, s.points);
  const { title, description } = chargingSearchHead(lang, subject, facts);
  const heading = chargingHeading(lang, subject, facts);
  const t = tallyOf(s.points);
  const near = nearShown(reads.near, s);
  const credits = creditsOwed(reads, near.map((n) => n.family), familiesOf(w));
  const answers = [reads.site.meta, reads.near?.meta, reads.location?.meta] as const;
  const attrs = headAttrs({ heading, title, description, name, street: streetLine(s.street, s.number), postcode: s.postcode, city: s.city, slug: reads.slug, facts: siteFacts(s, now) });
  const sources = creditsOfSeveral(lang, answers, oncePerText(withNotesOf(answers[0], answers), credits), { adapted: false });
  const state = chargingStateHtml(lang, s, now, true);
  return (
    `<section class="energypage energypage--charging" id="energypage"${attrs}>` +
    chargingFirst(lang, s, t, w, leftOut(heading, [s.operator, s.name === subject.street ? null : s.name]), now) +
    pointsTable(lang, s, now) +
    (state === "" ? "" : `<div class="energypage__site">${state}</div>`) +
    nearHtml(lang, near) +
    `<footer class="energypage__src">${sources}<p class="energypage__stand">${esc(momentText(lang, now, now))}</p></footer>` +
    `</section>`
  );
}

/** "2/4 frei" in the status line, as of the newest status it counts; without one, that there is none. Then the prices and the lead. */
function chargingFirst(lang: Lang, s: Site, t: Tally, w: Whereabouts, names: readonly string[], now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  const lamp = chargingLamp(t);
  const said = currentOf(t) > 0 ? `${String(t.available)}/${String(s.points.length)} ${esc(e.free)}` : esc(BLOCKS_COPY[lang].place.charging.noStatus);
  const route = mapLinkOf(lang, s);
  const address = addressOf(s.street, s.number, [s.postcode, s.city].filter((x) => x !== null).join(" ") || null);
  return (
    `<div class="pagefirst" id="page-first">` +
    String(statusLine({ lamp, lampWord: raw(esc(PAGE_HEAD_COPY[lang].lamp[lamp])), sentence: raw(said), stand: raw(esc(fill(e.stand, { t: berlinWhenDay(lang, currentAt(s.points) ?? now, now) }))), id: "energy-status" })) +
    pricesLine(lang, s.points, true, now) +
    energyLead(lang, { offer: offerSentences(lang, s.points), wholeDay: leadSaysAlways(s, siteFacts(s, now)), address: [...names, address] }, w) +
    (route === "" ? "" : `<p class="energypage__first">${route}</p>`) +
    `</div><!--/page-first-->`
  );
}

/** The sources: every line of the site's answer, the lines of the sites nearby shown, and those of the places the facts name, each family once. */
function creditsOwed(reads: ChargingReads, near: readonly string[], places: readonly (string | null)[]): readonly Attribution[] {
  const linesOf = (r: BlockRead | null, families: readonly (string | null)[]): readonly Attribution[] => families.flatMap((f) => r?.meta.attribution.filter((a) => a.family === f) ?? []);
  const owed = [...reads.site.meta.attribution, ...linesOf(reads.near, near), ...linesOf(reads.location, places)];
  return [...new Map(owed.map((a) => [a.family, a])).values()];
}
