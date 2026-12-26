/**
 * One charging site's page (viafrei-web#13) in the fragment contract `energyHeadOf` and `EnergyPage.astro` read: the root
 * carries the head (`data-h1`, `data-title`, `data-description`, `data-name`, `data-street`, `data-postcode`,
 * `data-city`), then the first block (the lamp, "2/4 frei · 150 kW · CCS2, Typ 2", the Stand, the map link), the table of
 * every charge point, the site's block, the charging sites nearby, the lead, the facts (address, operator, town, Land,
 * nearest junction) and the sources with the Stand.
 *
 * The licence rules are the data steward's ruling: a charging page names no fuel station and carries no fuel datum.
 */
import { esc, landNameOf, PAGE_HEAD_COPY, raw, statusLine } from "@viafrei/design";
import { berlinWhenDay, type BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { chargingHead as chargingSearchHead } from "../../blocks/heads.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { type Whereabouts, whereaboutsOf } from "../../blocks/whereabouts.js";
import type { Attribution } from "../../home/germany-now.js";
import { momentText } from "../../home/tiles-render.js";
import { creditsOfSeveral, oncePerText, withNotesOf } from "../../shared/credit-lines.js";
import { nameHtml } from "../../shared/html.js";
import { motorwayExitPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { exitSlug } from "../../site/slug.js";
import { statePath, STATES } from "../../site/states.js";
import { addressOf, placeHeading, streetLine } from "./address.js";
import { chargingBlockHtml, mapLinkOf } from "./block.js";
import { chargingFactsOf, headAttrs } from "./head.js";
import { link, nearItem, type NearSite, nearSitesOf } from "./near.js";
import { plugHtml } from "./plugs.js";
import { pointsTable } from "./points.js";
import { kwText } from "./power.js";
import { ENERGY_ALTERNATIVES_SHOWN } from "./rules.js";
import { type Site, siteOf, type Tally, tallyOf } from "./site.js";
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
  const { facts, used } = chargingFacts(lang, s, w, address);
  // the sites nearby: only those whose own feed's line the answer carries (a row that cannot be credited is not shown)
  const nearFamilies = new Map<string, Attribution>((reads.near?.meta.attribution ?? []).map((a) => [a.family, a] as const));
  const near = reads.near === null ? [] : nearSitesOf(reads.near.data, s).filter((n) => nearFamilies.has(n.family)).slice(0, ENERGY_ALTERNATIVES_SHOWN);
  const nearList =
    near.length === 0
      ? ""
      : `<h2>${esc(e.nearCharging)}</h2><ul class="energypage__near">${near.map((n) => nearItem(lang, n)).join("")}</ul>`;
  const credits = pageCredits(reads, near, nearFamilies, used);
  const answers = [reads.site.meta, reads.near?.meta, reads.location?.meta] as const;
  const attrs = headAttrs({ h1: placeHeading(town, s.street), title, description, name, street: streetLine(s.street, s.number), postcode: s.postcode, city: s.city, slug: reads.slug });
  const sources = creditsOfSeveral(lang, answers, oncePerText(withNotesOf(answers[0], answers), [...credits.values()]), { adapted: false });
  return (
    `<section class="energypage energypage--charging" id="energypage"${attrs}>` +
    chargingFirst(lang, s, t, now) +
    pointsTable(lang, s, now) +
    `<div class="energypage__site">${chargingBlockHtml(lang, s, now, mapLinkOf(lang, s), null, "all")}</div>` +
    nearList +
    `<p class="energypage__lead">${esc(e.chargingLead)}</p>` +
    `<ul class="energypage__facts">${facts.join("")}</ul>` +
    `<footer class="energypage__src"><h2>${esc(e.sources)}</h2>${sources}<p class="energypage__stand">${esc(momentText(lang, now, now))}</p></footer>` +
    `</section>`
  );
}

/** "2/4 frei · 150 kW · CCS2, Typ 2". Only a point with a current state counts; a site with none says it has no status. */
function firstLine(lang: Lang, t: Tally, total: number, maxKw: number | null, plugs: readonly string[]): string {
  const free = chargingLamp(t) !== "unknown" ? `${String(t.available)}/${String(total)} ${esc(BLOCKS_COPY[lang].energy.free)}` : esc(BLOCKS_COPY[lang].place.charging.noStatus);
  return [free, maxKw === null ? null : esc(kwText(lang, maxKw)), plugs.length === 0 ? null : plugs.join(", ")].filter((x): x is string => x !== null).join(" · ");
}

/** The page's first block: the operator, the status line and the route link. */
function chargingFirst(lang: Lang, s: Site, t: Tally, now: Date): string {
  const e = BLOCKS_COPY[lang].energy;
  const lamp = chargingLamp(t);
  const plugs = [...new Set(s.points.flatMap((p) => p.plugs))].map((p) => plugHtml(lang, p));
  const powers = s.points.map((p) => p.maxKw).filter((x): x is number => x !== null && x > 0);
  const route = mapLinkOf(lang, s);
  return (
    `<div class="pagefirst" id="page-first">` +
    (s.operator === null ? "" : `<p class="energypage__who" translate="no">${esc(s.operator)}</p>`) +
    String(statusLine({ lamp, lampWord: raw(esc(PAGE_HEAD_COPY[lang].lamp[lamp])), sentence: raw(firstLine(lang, t, s.points.length, powers.length === 0 ? null : Math.max(...powers), plugs)), stand: raw(esc(fill(e.stand, { t: berlinWhenDay(lang, now, now) }))), id: "energy-status" })) +
    (route === "" ? "" : `<p class="energypage__first">${route}</p>`) +
    `</div><!--/page-first-->`
  );
}

/** The facts: the address, the operator, the town, the Land and the nearest junction, each a link where a page exists; with the families of the places they name. */
function chargingFacts(lang: Lang, s: Site, w: Whereabouts, address: string | null): { readonly facts: readonly string[]; readonly used: readonly (string | null)[] } {
  const e = BLOCKS_COPY[lang].energy;
  const facts = [`<li>${esc(e.address)}: ${address === null ? "–" : nameHtml(address)}</li>`, ...(s.operator === null ? [] : [`<li>${esc(e.operator)}: ${nameHtml(s.operator)}</li>`])];
  const used: (string | null)[] = [];
  if (w.town !== null) {
    facts.push(`<li>${esc(e.town)}: ${w.town.slug === null ? nameHtml(w.town.name) : link(placePath(lang, w.town.slug), w.town.name)}</li>`);
    used.push(w.town.family);
  }
  const land = w.land === null ? null : STATES[Number(w.land.code) - 1];
  const landName = w.land === null ? null : landNameOf(lang, w.land.code);
  if (land !== undefined && land !== null && landName !== null) {
    facts.push(`<li>${esc(e.land)}: ${link(statePath(lang, land.slug), landName)}</li>`);
    used.push(w.land?.family ?? null);
  }
  if (w.exit !== null) {
    const exitNo = w.exit.number === null ? "" : `${w.exit.number} `;
    const label = `${w.exit.road} ${exitNo}${w.exit.name}`;
    facts.push(`<li>${esc(e.exit)}: ${link(motorwayExitPath(lang, w.exit.road, exitSlug({ no: w.exit.number, name: w.exit.name })), label)} <span class="energypage__dist">${esc(distanceText(lang, w.exit.metres))}</span></li>`);
    used.push(w.exit.family);
  }
  return { facts, used };
}

/** The sources: the site's answer's lines, the nearby sites' own, and the lines of the places the facts name, each line once (two families of one publication print one). */
function pageCredits(reads: ChargingReads, near: readonly NearSite[], nearFamilies: ReadonlyMap<string, Attribution>, used: readonly (string | null)[]): Map<string, Attribution> {
  const credits = new Map<string, Attribution>();
  for (const a of reads.site.meta.attribution) credits.set(a.family, a);
  for (const n of near) credits.set(n.family, nearFamilies.get(n.family) as Attribution);
  for (const f of used) {
    const a = f === null ? undefined : reads.location?.meta.attribution.find((x) => x.family === f);
    if (a !== undefined) credits.set(a.family, a);
  }
  return credits;
}
