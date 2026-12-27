/**
 * The Art. 13 DSGVO privacy notice, German and binding on every language's page: which sections it has, in which order,
 * and when a section or a sentence is shown. The words are `privacy/*.json`, a file per section, printed by `blocks.ts`.
 *
 * The words are the data steward's and ship with the mechanism they describe: a word is changed when the site does
 * something else, and only there. Where each section comes from, and what keeps it true:
 *
 * - The notice was carried over verbatim from the pre-1.6 static page (#379 PR-07, GA rule 6; #405), changed only where
 *   the old wording would be false on the new site: analytics runs on `ANALYTICS_PAGES` (`site/pages.ts`), and the
 *   withdraw control is the `ConsentWithdraw` island.
 * - `hosting` (#1235, ruling S4 on #1232's copy set, 2026-11-10): Hetzner Online GmbH as the Art. 28 processor, true
 *   since the AVV of 2026-11-10 (#1276), the data centre read off the server's own page (FSN1, Falkenstein/Vogtland).
 *   Contabo stays named until the old host's personal data is actually deleted (S19); the sentence saying so goes in
 *   only after the deletion, and no retention period of section 3 changes with the move.
 * - `cloudflare` (#1267, 2026-11-09): verified that day against Cloudflare's privacy policy (effective 2025-11-04), its
 *   customer DPA v6.4 (2026-04-03), the Self-Serve Subscription Agreement § 6.1, the cookie reference (`__cf_bm`), the
 *   Challenge Passage docs (`cf_clearance`, 30 min default) and the analytics changelog of 2026-10-02 (31 days on Free).
 *   It is true only while JavaScript detections stay off, Challenge Passage stays at 30 minutes and nothing else of
 *   Cloudflare's injects into our pages: Email Address Obfuscation (on by default; it would also break the § 5 DDG e-mail
 *   under our CSP), Rocket Loader, Server-Side Excludes, Web Analytics/RUM (cloudflareinsights), Zaraz and Cloudflare
 *   Fonts stay off: `/`, `/de/datenschutz` and `/de/impressum` through the proxy carry no `cdn-cgi`, `email-protection`
 *   or `cloudflareinsights` (recorded on #1267).
 *   Its scope since the cutover (#1233, #1235 S4 bullet 4; ruling of 2026-11-11, DPA v6.4 re-read that day, Annex 1
 *   covers end users of "domains, networks, websites, and APIs"): ALL names (apex, www, mcp; admin and status until they
 *   were retired on 2026-11-18) are proxied, each origin site requires Cloudflare's Authenticated Origin Pulls client
 *   certificate from our own CA, mail stays DNS-only, so no name bypasses Cloudflare and the objection paragraph offers
 *   no bypass. "nicht zwischengespeichert" for mcp is true only while the zone's cache-bypass rule for that host holds.
 * - `website-logs`: the GPC/DNT fields, the purpose and the seven-day retention are the text of 2026-10-11 (#535).
 * - `overload` ("Schutz vor Überlastung"): the sentence on the per-refusal line is the owner-approved amendment of
 *   2026-12-17 (one line per interim page: the address template, a closed reason, the class; no address, hash or
 *   User-Agent), covered by the ruling of that day with the 30-day deletion of the error table it can reach.
 * - `mcp-logs`: "Nutzungsstatistik" (#532, the MCP usage ledger) was signed on 2026-10-08; its recipient sentence for a
 *   render WITH a tag (the daily totals to GA4, #536) is the text of 2026-10-11. Without a tag the export is off
 *   (`offReason` in packages/ingest/src/cli/usage-analytics.ts needs GOOGLE_TAG), so "an niemanden weitergegeben" is true.
 * - `error-reports` and the MCP amendment: text of 2026-10-14 (#741), verbatim; they ship with the collector they
 *   describe (the host error collector, migration 0132).
 * - `visitors` with its separate objection box, the no-tag sentence of section 5 and the pointer under "Ihre
 *   Rechte": text of 2026-10-11 (#535), verbatim, with the mechanism (the edge configuration, the edge log rotation,
 *   packages/ingest/src/cli/site-visits.ts, ruling C10). The interest balancing is packages/ingest/PRIVACY-visitor-count.md.
 * - `google-analytics`: `#ga-ereignisse` ("Automatisch erfasste Ereignisse") and the motorway item's "beim Laden der
 *   Seite" are the text of 2026-10-21 (G5.7 interim): the GA stream's enhanced measurement, page changes and outbound
 *   clicks OFF since that day (owner, Admin API; v2.3.7 removed their items), the five still ON listed. When an event
 *   changes, G5.7 says what moves. The motorway item is true with and without the motorway pages' position.
 * - `clarity` (Microsoft Clarity, #717): the ruling of 2026-10-27 (C-1 to C-14). Microsoft is an INDEPENDENT controller
 *   under the Clarity Terms of Use v5 § 4.4 c) i., never our Art. 28 processor, and its own purposes (§ 4.4 c) iii.) are
 *   named because § 4.4 b) and d) require it. "beendet die Seite Clarity vor dem Klick" is true only with C-4 in code.
 *   Its first sentence names the pages Clarity runs on (`measurementOf` in `site/pages.ts`): not the motorway pages.
 * - `choices`: "Themenauswahl" (anchor `themen`, #1050) replaced the "Mein Tag" paragraph of #798 (text of 2026-10-18).
 *   The topic filter's choice IS the address (`?topics=`, reaching the server log and, with consent, GA's page address),
 *   and `viafrei.topics` is written only after the "merken" click. This filter reverses the steward's condition C1 of
 *   #798 ("never submitted") on the owner's #1050. The text ships with the filter (src/lib/topic-filter.ts).
 * - `place`: the motorway pages' position (#890), text of 2026-10-21 (G5 as amended, G5.10): the paragraph
 *   `#ort-autobahn` and the heading that names the motorway pages are shown exactly when `motorwayAroundOn()` is true, so
 *   the notice and the switch cannot disagree.
 */
import { ADDRESS_PENDING_NOTE, type Identity } from "../lib/identity.js";
import { blocksHtml, fillSlots, holds, type Block, type Conditions } from "./blocks.js";
import choices from "./privacy/choices.json" with { type: "json" };
import clarity from "./privacy/clarity.json" with { type: "json" };
import cloudflare from "./privacy/cloudflare.json" with { type: "json" };
import controller from "./privacy/controller.json" with { type: "json" };
import crawlerCheck from "./privacy/crawler-check.json" with { type: "json" };
import errorReports from "./privacy/error-reports.json" with { type: "json" };
import googleAnalytics from "./privacy/google-analytics.json" with { type: "json" };
import hosting from "./privacy/hosting.json" with { type: "json" };
import keptOnDevice from "./privacy/kept-on-device.json" with { type: "json" };
import liveReads from "./privacy/live-reads.json" with { type: "json" };
import mcpLogs from "./privacy/mcp-logs.json" with { type: "json" };
import noTracking from "./privacy/no-tracking.json" with { type: "json" };
import overload from "./privacy/overload.json" with { type: "json" };
import place from "./privacy/place.json" with { type: "json" };
import rights from "./privacy/rights.json" with { type: "json" };
import statusPage from "./privacy/status-page.json" with { type: "json" };
import visitors from "./privacy/visitors.json" with { type: "json" };
import websiteLogs from "./privacy/website-logs.json" with { type: "json" };

/** The notice's sections in the order they are printed; a section with a condition is shown only while it holds. */
const PRIVACY_SECTIONS: readonly { readonly when?: string; readonly blocks: readonly Block[] }[] = [
  { blocks: controller },
  { blocks: hosting },
  { blocks: cloudflare },
  { blocks: websiteLogs },
  { blocks: overload },
  { blocks: crawlerCheck },
  { blocks: mcpLogs },
  { blocks: statusPage },
  { blocks: liveReads },
  { blocks: errorReports },
  { blocks: visitors },
  { when: "noAnalytics", blocks: noTracking },
  { when: "analytics", blocks: googleAnalytics },
  { when: "clarity", blocks: clarity },
  { blocks: choices },
  { blocks: place },
  { blocks: keptOnDevice },
  { blocks: rights },
];

export type PrivacyFacts = {
  readonly id: Identity;
  readonly imprintHref: string;
  /** Whether a GOOGLE_TAG is configured for this render. */
  readonly analytics: boolean;
  /** #717: whether Microsoft Clarity is configured (an id, switched on); said only beside the tag. */
  readonly clarity: boolean;
  /** #890: whether the motorway pages determine a place. */
  readonly motorwayAround: boolean;
};

/** What the words of the notice may depend on, by the name the data uses. */
export const privacyConditions = (f: PrivacyFacts): Conditions => ({
  addressKnown: !f.id.addressPending,
  addressPending: f.id.addressPending,
  phone: f.id.phone !== undefined,
  analytics: f.analytics,
  noAnalytics: !f.analytics,
  clarity: f.analytics && f.clarity,
  motorwayAround: f.motorwayAround,
  noMotorwayAround: !f.motorwayAround,
});

/** Where the withdraw control stands: the one piece of the notice that is no text. */
const WITHDRAW = "{withdraw}";

/** The notice under its title, for these conditions: the HTML before the withdraw control and, where it is shown, after it. */
export function privacyHtml(f: PrivacyFacts, conditions: Conditions = privacyConditions(f)): readonly string[] {
  const { name, street, city, email, phone = "", authority } = f.id;
  const slots = { name, street, city, email, phone, authority, addressNote: ADDRESS_PENDING_NOTE, imprint: f.imprintHref };
  const shown = PRIVACY_SECTIONS.filter((s) => holds(conditions, s.when));
  return shown.map((s) => blocksHtml(conditions, s.blocks)).join("").split(WITHDRAW).map((html) => fillSlots(html, slots));
}
