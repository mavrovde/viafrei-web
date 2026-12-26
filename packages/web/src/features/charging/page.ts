/**
 * One charging site's page (viafrei-web#13) in the fragment contract `energyHeadOf` and `EnergyPage.astro` read: the root
 * carries the head (`data-h1`, `data-title`, `data-description`, `data-name`, `data-street`, `data-postcode`,
 * `data-city`), then the first block (the lamp, "2/4 frei · 150 kW · CCS2, Typ 2", the Stand, the map link), the table of
 * every charge point, the site's block, the charging sites nearby, the lead, the facts (address, operator, town, Land,
 * nearest junction) and the sources with the Stand.
 *
 * The licence rules are the data steward's ruling: a charging page names no fuel station and carries no fuel datum.
 */
import { esc, PAGE_HEAD_COPY, raw, statusLine } from "@viafrei/design";
import { berlinWhenDay, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { chargingHead as chargingSearchHead } from "../../blocks/heads.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { whereaboutsOf } from "../../blocks/whereabouts.js";
import type { Attribution } from "../../home/germany-now.js";
import { momentText } from "../../home/tiles-render.js";
import { creditsOfSeveral, oncePerText, withNotesOf } from "../../shared/credit-lines.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { addressOf, placeHeading, streetLine } from "./address.js";
import { chargingBlockHtml, mapLinkOf } from "./block.js";
import { chargingFacts } from "./facts.js";
import { chargingFactsOf, headAttrs } from "./head.js";
import { link, nearItem, nearShown } from "./near.js";
import { plugHtml } from "./plugs.js";
import { pointsTable } from "./points.js";
import { kwText } from "./power.js";
import { currentOf, maxPowerOf, plugsOf, type Site, siteOf, type Tally, tallyOf } from "./site.js";
import { chargingLamp } from "./status.js";

type ChargingReads = { readonly site: BlockRead; readonly slug: string; readonly location: BlockRead | null; readonly near: BlockRead | null };

/** The fragment; null when the site's answer names no site. */
export function renderChargingPage(lang: Lang, reads: ChargingReads, now: Date): string | null {
  const s = siteOf(reads.site.data);
  if (s === null) return null;
  const e = BLOCKS_COPY[lang].energy;
  const w = reads.location === null ? { town: null, land: null, exit: null } : whereaboutsOf(reads.location.data);
  const name = s.operator ?? s.name ?? (streetLine(s.street, null) ?? s.id);
  const town = w.town?.name ?? s.city;
  const address = addressOf(s.street, s.number, [s.postcode, s.city].filter((x) => x !== null).join(" ") || null);
  // the search head (`heads.ts`): the site's own record and static facts only — its own town, never the whereabouts'
  // (a read that can fail); a row naming no one is the page's noun, never its id
  const { title, description } = chargingSearchHead(lang, { who: s.operator, own: s.name, street: streetLine(s.street, s.number), postcode: s.postcode, town: s.city }, chargingFactsOf(lang, s.points));
  const t = tallyOf(s.points);
  const facts = chargingFacts(lang, s, w, address);
  const near = nearShown(reads.near, s);
  const nearList = near.length === 0 ? "" : `<h2>${esc(e.nearCharging)}</h2><ul class="energypage__near">${near.map((n) => nearItem(lang, n)).join("")}</ul>`;
  const credits = creditsOwed(reads, near.map((n) => n.family), facts.map((f) => f.family));
  const answers = [reads.site.meta, reads.near?.meta, reads.location?.meta] as const;
  const attrs = headAttrs({ h1: placeHeading(town, s.street), title, description, name, street: streetLine(s.street, s.number), postcode: s.postcode, city: s.city, slug: reads.slug });
  const sources = creditsOfSeveral(lang, answers, oncePerText(withNotesOf(answers[0], answers), credits), { adapted: false });
  return (
    `<section class="energypage energypage--charging" id="energypage"${attrs}>` +
    chargingFirst(lang, s, t, now) +
    pointsTable(lang, s, now) +
    `<div class="energypage__site">${chargingBlockHtml(lang, s, now, mapLinkOf(lang, s), null, "all")}</div>` +
    nearList +
    `<p class="energypage__lead">${esc(e.chargingLead)}</p>` +
    `<ul class="energypage__facts">${facts.map((f) => factHtml(lang, f)).join("")}</ul>` +
    `<footer class="energypage__src"><h2>${esc(e.sources)}</h2>${sources}<p class="energypage__stand">${esc(momentText(lang, now, now))}</p></footer>` +
    `</section>`
  );
}

/** "2/4 frei · 150 kW · CCS2, Typ 2". Only a point with a current state counts; a site with none says it has no status. */
function firstLine(lang: Lang, s: Site, t: Tally): string {
  const free = currentOf(t) > 0 ? `${String(t.available)}/${String(s.points.length)} ${esc(BLOCKS_COPY[lang].energy.free)}` : esc(BLOCKS_COPY[lang].place.charging.noStatus);
  const maxKw = maxPowerOf(s);
  const plugs = plugsOf(s).map((p) => plugHtml(lang, p));
  return [free, ...(maxKw === null ? [] : [esc(kwText(lang, maxKw))]), ...(plugs.length === 0 ? [] : [plugs.join(", ")])].join(" · ");
}

/** The page's first block: the operator, the status line and the route link. */
function chargingFirst(lang: Lang, s: Site, t: Tally, now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  const lamp = chargingLamp(t);
  const route = mapLinkOf(lang, s);
  return (
    `<div class="pagefirst" id="page-first">` +
    (s.operator === null ? "" : `<p class="energypage__who" translate="no">${esc(s.operator)}</p>`) +
    String(statusLine({ lamp, lampWord: raw(esc(PAGE_HEAD_COPY[lang].lamp[lamp])), sentence: raw(firstLine(lang, s, t)), stand: raw(esc(fill(e.stand, { t: berlinWhenDay(lang, now, now) }))), id: "energy-status" })) +
    (route === "" ? "" : `<p class="energypage__first">${route}</p>`) +
    `</div><!--/page-first-->`
  );
}

function factHtml(lang: Lang, f: ReturnType<typeof chargingFacts>[number]): string {
  const name = f.name === null ? "–" : f.href === null ? nameHtml(f.name) : link(f.href, f.name);
  return `<li>${esc(f.label)}: ${name}${f.metres === null ? "" : ` <span class="energypage__dist">${esc(distanceText(lang, f.metres))}</span>`}</li>`;
}

/** The sources: every line of the site's answer, the lines of the sites nearby shown, and those of the places the facts name, each family once. */
function creditsOwed(reads: ChargingReads, near: readonly string[], places: readonly (string | null)[]): readonly Attribution[] {
  const linesOf = (r: BlockRead | null, families: readonly (string | null)[]): readonly Attribution[] => families.flatMap((f) => r?.meta.attribution.filter((a) => a.family === f) ?? []);
  const owed = [...reads.site.meta.attribution, ...linesOf(reads.near, near), ...linesOf(reads.location, places)];
  return [...new Map(owed.map((a) => [a.family, a])).values()];
}
