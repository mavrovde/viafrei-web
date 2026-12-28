/**
 * Real answers on the connect page (#472, extended for the v1.8.1
 * integrations): what each integration answers, shortened, with the moment the
 * data was read and the credit lines the answer carried. The cards stand in
 * `live-examples/`, one file per domain; how each was read is kept here.
 *
 * v1.7.6 (#472): a Trucklounge lorry park (#416) and the B3 roadworks (#451) —
 * both moved off in v1.8.16 by the rotation of the time, the two oldest, and back since #746.
 *
 * v1.8.16 (#486, #487), ASKED OF PRODUCTION (mcp.viafrei.de, serving v1.8.15) on
 * 2026-10-06 at 18:26–18:27 Europe/Berlin, one call each, read-only, the raw
 * answers kept outside the repository as the session's evidence:
 * - the lifts and escalators at a Köln Stadtbahn stop (Ebertplatz, #487), with
 *   the publisher named in full and its no-warranty sentence in every language;
 * - free hire bikes at a station (Kiel Hbf, Donkey Republic, #486).
 * (The page kept at most 25 cards from v1.8.16 to 2.1.23, rotating the oldest
 * off; #746 removed the cap — see the 2.1.24 paragraph below.)
 *
 * v1.8.1 (#460, #464, #465, #466, #467/#468), read off the RECORDED pulls of
 * 2026-10-05 because the feeds are not on production yet — each value names
 * the recording it was read from and, where one exists, the handler test that
 * replays that recording through the real tool:
 * - a lift out of service at Köln Hbf (DB OpenStation, #464);
 * - a published service alert with its validity (DELFI GTFS-RT, #466);
 * - a regional-train delay from DELFI SIRI ET (#465);
 * - a charger's live status from e-clearing.net (#468);
 * - a Köln car park from the city's own facility table (#460).
 * v1.8.2 (#474, #470), read off the RECORDED pulls of 2026-10-05 the same
 * way, each replayed through the real tool on the committed fixture:
 * - a city roadworks message found by place (Berlin, #474);
 * - a Land-road roadworks site (Thüringen's L1025, #470).
 * v1.8.2 PR 3 audit (#455, #473), the same way, from the recorded pulls of
 * 2026-10-05 (`fixtures/mobilithek/recorded/roadworks-ald-sn.xml`,
 * `situation-traffic-sh.xml`) replayed through the real tools on a throwaway
 * database, each item still in force on the day it was recorded:
 * - a Bundesstraße site in Sachsen (the B6 at Oschatz, LASuV, #455);
 * - a street closure the Schleswig-Holstein police office reports, found by
 *   place (Kiel's Werftstraße, #473).
 * Not given an example, for a stated reason and nothing invented: Köln's
 * events (#462) — every one of the ten situations in the recorded pull had
 * ENDED when it was pulled (the latest end 2026-09-21, the fixture's header),
 * so the tool answers Köln with no event; Hannover (#475) — its publication
 * is empty.
 * v1.8.2 PR 3, owner 2026-10-05 ("find more interesting and useful examples,
 * about parkings for example"), ASKED OF PRODUCTION (mcp.viafrei.de, serving
 * v1.8.0) on 2026-10-05 between 20:11 and 20:16 Europe/Berlin, read-only, the
 * raw answers kept outside the repository as the session's evidence:
 * - a secure lorry park on the A7 with live free spaces (Bosch, #412/#434);
 * - Park+Ride before switching to the train, kept apart (P+R NRW, #415);
 * - a departure with its live delay and a platform change (Berlin Hbf, #441);
 * - a conurbation's punctuality (Rhein-Ruhr as one region, #442);
 * - tomorrow's roadworks on a long route (BASt, the A7);
 * - a closure ahead (the A1 in Hamburg, Autobahn GmbH; since v1.9.6 the A7 south of Hamburg);
 * - a weather check before a mountain drive (DWD, read every 5 minutes since 1.7.0).
 * v1.8.9, data steward 2026-10-06 (#454 C1): the Baden-Württemberg police
 * message is gone from the page. Its RVWD condition allows the message only
 * unabridged and only while current; a dated card reworded into seven
 * languages is neither. In its place, asked of production: a closed slip road
 * on the A6 from the Autobahn GmbH (`motorway`), a source with no such
 * condition. An example crediting a source whose catalogue row carries a
 * condition must quote its `verbatim` message in every language — pinned.
 * Owner 2026-10-05 ("I want normal useful fuel examples"; consumer information on
 * our own page, owner's decision), asked of production at 20:44 the same way:
 * - the cheapest E10 in a city (Köln). The diesel by the A3 (Würzburg) and the
 *   E10 in Stuttgart moved off in v1.8.18 (the rotation below: the oldest
 *   cards of the oldest release go first, and fuel keeps its newest).
 *   Each card carries the Tankerkönig credit and the MTS-K consumer-information
 *   note verbatim, and says that a fuel price is an example of that evening.
 *   The price is split into `euro` and `cent` so each language writes its own
 *   decimal mark. `asOf` is the moment asked; `reported` is the station's own
 *   report time, as the answer printed it ("Preis von …").
 * These carry no `recheck`: they are production's own answers.
 * v1.8.9, ASKED OF PRODUCTION (mcp.viafrei.de, serving v1.8.8) on 2026-10-06
 * between 03:51 and 04:01 Europe/Berlin, one call per example, the raw answers
 * kept outside the repository as the session's evidence — the recheck the
 * v1.8.1/v1.8.2 examples were flagged for:
 * - confirmed and re-dated: the L1025 (#470), Kiel's Werftstraße (#473, asked by
 *   its own coordinates; "Werftstraße, Kiel" is ambiguous to the resolver);
 * - confirmed with production's figures: Köln Hbf's lifts (#464 — the lift that
 *   was out of service is back, so "none reported"), the B6 in Sachsen (#455 —
 *   nine sites, Oschatz among them), a Köln car park (#460 — Brückenstraße, open
 *   and fresh, where Am Gürzenich is reported closed at night);
 * - REMOVED, because production does not give the answer: the DELFI SIRI ET
 *   train (#465) — the block appears only when DB Timetables fails or answers
 *   without realtime, and at 03:51 DB answered Frankfurt (Main) Hbf in full, so
 *   no question can be relied on to show it; Berlin's Schiffbauerdamm (#474) —
 *   asked by the example's own coordinates, the 11-line answer is filled by the
 *   Autobahn GmbH's 26 closures before any Senatsverwaltung message, and asked
 *   by place, "Schiffbauerdamm, Berlin" resolves to Wismar;
 * - re-figured: the service alert (#466) — the recording's VBN line 201 is not
 *   among the six of 181 alerts production lists for Niedersachsen; the card
 *   quotes the first, the L133 closure between Lilienthal and Grasberg;
 * - still to re-ask: the e-clearing.net charger (#468) — production timed out
 *   twice (fixed in this release), so `recheck: "v1.8.9"`.
 * v1.8.10, ASKED OF PRODUCTION (mcp.viafrei.de, serving v1.8.9) on 2026-10-06 at
 * 05:26–05:28 Europe/Berlin, one call per example, the raw answers kept outside
 * the repository as the session's evidence:
 * - the charger (#468), re-asked: five sites at the address, one "1 von 1 frei",
 *   four "keine Statusdaten" — reworded and re-dated, `recheck` cleared;
 * - two AFIR pairs with their live half (#467): an EnBW fast charger in Würselen
 *   (EnBW static + EnBW availability) and a JOLT fast charger in Hamburg through
 *   Eco-Movement (static + availability). Tesla's live status is already on the
 *   home's "Laden" moment (Hilden, both Tesla lines); VW cannot have one — its two
 *   halves share no identifier (#467, measured 2026-10-05).
 * - Berlin's Schiffbauerdamm back (#474) — CONFIRMED on production v1.8.10 at
 *   2026-10-06T04:31:20Z (same first line, period and credits; Stand 06:24), flag dropped: production cannot
 *   give this answer before the v1.8.10 deploy — by place "Schiffbauerdamm, Berlin"
 *   resolved to a stop in Wismar, and by coordinates the A100/A111 closures filled
 *   the answer first; both are fixed in this release. The figures are the
 *   Senatsverwaltung message as production's database holds it (read-only SELECT
 *   on `road_events_live`, 2026-10-06 05:20 Europe/Berlin). After the deploy, ask
 *   `check_road_status {"place":"Schiffbauerdamm, Berlin","language":"de"}` once,
 *   confirm or replace the figures, the Stand and the credits, and drop the flag.
 * v1.8.12 (#481, #482, #484, #485), ASKED OF PRODUCTION (mcp.viafrei.de, serving v1.8.12) on 2026-10-06 between
 * 12:25 and 12:29 Europe/Berlin, one call per example, read-only, the raw answers kept outside the repository as the
 * session's evidence — one card per feed that went live in that release (owner: each feed ships with a site example):
 * - a charger's live status through MobiData BW's OCPDB, chargecloud's points (Köln, Ottostraße 7, #481);
 * - a charger only the Bundesnetzagentur's Ladesäulenregister knows, said as having no live status (Freiburg, #482);
 * - a Hamburg car park with the city's own caveat that its real-time data is unverified (Europa-Passage, #484);
 * - a Münster car park from the city's Parkleitsystem (Parkhaus Stubengasse, #485).
 * Each card credits exactly the sources its answer returned.
 * v1.9.14 (#488): a planned Bundesstraße site in Baden-Württemberg (the B27 at Bad Dürrheim, BEMaS via MobiData BW),
 * read off the RECORDED cut of 2026-10-11 and replayed through the real tool, `recheck: "v1.9.14"` — BEMaS is not on
 * production yet. It moved the oldest card off by the rotation: the Köln car park (v1.8.1, #460), deleted here and
 * from the seven catalogues in the same change. The signed BW detours (#492) have no card: they ride on a motorway
 * closure's answer only when the closure's words name a detour's junction pair, and no such answer has been seen.
 * v1.9.14 (#490): Hamburg's city roadworks by place (Bauweiser), read off the recorded pull the same way,
 * `recheck: "v1.9.14"`. The roads integration of both (1.9.15) put 26 cards against the cap of 25, and the rotation
 * moved the next-oldest off: the e-clearing.net charger in Düsseldorf (v1.8.1, #468; re-asked in v1.8.10), deleted
 * here and from the seven catalogues in the same change. The charging domain keeps its newer cards (EnBW, Eco-Movement,
 * OCPDB, the Ladesäulenregister).
 *
 * 2.1.24 (#746, owner 2026-10-15: "restore every removed example"), ASKED OF PRODUCTION (mcp.viafrei.de,
 * serverInfo 2.1.23) on 2026-10-16 between 21:14 and 21:21 Europe/Berlin, one call per card with `language: "de"`,
 * every fuel question ONCE, the raw answers kept outside the repository as the session's evidence. The page budget
 * that rotated cards off is 500 KB since #742, so CONNECT_CARD_CAP and the rotation are gone: every card is on the page
 * again, and the seven that had moved off are back — the e-clearing.net charger, the Köln car park, the Trucklounge
 * lorry park (with its ODbL § 4.6 offer), the B3 roadworks, the regional train (with a new question, its comment says
 * why) and the two fuel cards by the A3 and in Stuttgart. Every card's figures and Stand are that evening's; a sentence
 * was rewritten in all seven languages wherever the answer said something else, the card's comment saying so, and the
 * two recordings (`hhworks`, `bwroad`) were confirmed or replaced on production, so nothing carries `recheck`. One card
 * was REPLACED: `lsr` (the Freiburg address answers from an AFIR feed now). Not restored, for a stated reason: the
 * Baden-Württemberg police message (`police`), removed for the RVWD condition (#454 C1), not for the budget.
 * 2.5.4: every card ASKED OF PRODUCTION again on 2026-11-02 between about 13:58 and 14:23 Europe/Berlin, one call per
 * card with `language: "de"`, every fuel question ONCE; each card's comment quotes that answer and says what was reworded
 * (in all 22 languages). Two were replaced in kind: `kiel` (the ferry's message had ended; a closure from the city of
 * Kiel's own roadworks list, the same question shape) and `platform` (no platform change on the board; a live delay).
 * `test/example-freshness.test.ts` fails a card older than 14 days against the real clock.
 * 2026-11-18: every card ASKED OF PRODUCTION again between 14:29 and 14:31 Europe/Berlin, one call per card with
 * `language: "de"`, every fuel question ONCE (B27: the week 23.-29.11.; A7 tomorrow: 19.11.). Cards whose sentence still
 * holds took that day's figures and Stand (the per-card comments still quote the 02.11 answers); `fuelcity` had no
 * current price, so it takes the "no new price" sentence. Asked again 14:30-14:40: kiel, lorry, parkride and citywork
 * still hold; carpark (Altstadt-Nord/Hbf) and platform (ICE 600) take a new subject; ecomove names the operator. No
 * subject fitted after five candidates each, so stadtbahn, lift, ocpdb, charger, landroad and weather were reworded in
 * all 22 languages to that day's answer for the same subject (asked 14:37-14:52).
 * 2026-11-30: every recorded card ASKED OF PRODUCTION again in daytime (owner decision 2026-11-30, option A: a stale
 * card is re-asked, not retired), the main app's reviewed recording of that day (2.6.63), carried here card by card
 * with its words in all 22 languages; each card's comment quotes that answer. The fuel cards are answered live here
 * (owner 2026-12-02), so they take no part. Spot checks on 2026-12-02 about 11:50 Europe/Berlin found the carpark,
 * lift and bike answers still in the same shape.
 * 2026-12-28: every recorded card ASKED OF PRODUCTION again between 02:16 and 02:30 Europe/Berlin, one call per card with
 * `language: "de"`; every Stand is the minute of the question. Night answers: few trips and trains, no jams. Another place
 * for `lsr` (Meschede), `saxony` (the S172), `carpark` (An Farina) and `platform` (Köln Hbf); each card's comment says why.
 *
 * The WORDS are copy and live in the deck (`connectPage.live.*`), one per
 * language. The VALUES are figures read off one answer and are the same in
 * every language, so they live here — and nowhere is a figure made up. A value
 * not yet read would carry the marker — the constant `TODO_VALUE`, whose value
 * is the string "TODO-VALUE" — which `test/live-examples.test.ts` names.
 *
 * Proper names (a park, a station, a stop, a street address) are rendered
 * `translate="no"`, so a translated page names them and the language check
 * (#449) judges them as names, not as copy. `name` is the one name a question
 * leads with (and the answer is headed by); `names` are any further names the
 * question or the answer puts in a `{placeholder}`.
 */
import { isRetired } from "./example-ledger.js";
import { CHARGING_CARDS } from "./live-examples/charging.js";
import { FUEL_CARDS } from "./live-examples/fuel.js";
import { PARKING_CARDS } from "./live-examples/parking.js";
import { ROADS_CARDS } from "./live-examples/roads.js";
import { TRANSIT_CARDS } from "./live-examples/transit.js";
import { CARD_ORDER, type LiveExample, type RecordedExample } from "./live-examples/types.js";

/** The placeholder a value carries until it is read off a production answer. */
export const TODO_VALUE = "TODO-VALUE";

export const isRecorded = (e: LiveExample): e is RecordedExample => e.domain !== "fuel";

const placeOf = (e: LiveExample): number => CARD_ORDER.indexOf(e.key);
/** Every card, in the order the pages show them (`CARD_ORDER`). */
export const LIVE_EXAMPLES: readonly LiveExample[] = [...TRANSIT_CARDS, ...PARKING_CARDS, ...CHARGING_CARDS, ...FUEL_CARDS, ...ROADS_CARDS].sort((a, b) => placeOf(a) - placeOf(b));

/**
 * The cards the connect page renders: every card `RETIRED_FUEL` does not hold off (data-steward Verdict 2,
 * at most three Tankerkönig examples on the whole site).
 */
export const CONNECT_EXAMPLES: readonly LiveExample[] = LIVE_EXAMPLES.filter((e) => !isRetired(`card:${e.key}`));

/**
 * When the Kiel card stops being true (data steward, #473; re-asked 2026-12-28): the full closure the answer lists is
 * planned until 11.04.2027 (summer time, so +02:00; the answer gives a date, no hour, so the card holds to the start of
 * that day), and it answers "yes" to a "right now" question. After this instant the card must be asked of production
 * again and replaced, or reworded — the test that reads it compares against the real clock on purpose. One
 * constant, and the example's own `to` value is pinned to it, so the two cannot drift apart.
 */
export const KIEL_CARD_EXPIRES = new Date("2027-04-11T00:00:00+02:00");

/**
 * When the Berlin card stops being true (#474; reworded 2026-11-30): the full closure the answer lists near the
 * Schiffbauerdamm runs "bis 22.12.2028, 00:00" Europe/Berlin (winter time, so +01:00), and the card answers "yes" to a
 * "right now" question. The same rule as the Kiel card: after this instant ask production again and replace it, or
 * reword it. Pinned to the example's `to`.
 */
export const CITYWORK_CARD_EXPIRES = new Date("2028-12-22T00:00:00+01:00");

/**
 * When the closure card stops being true (re-asked 2026-12-28): this construction phase of the A7 works between
 * HH-Volkspark and HH-Othmarschen ends "18.10.27 um 00:00 Uhr" (summer time, so +02:00). The same rule as the Kiel
 * card. Pinned to the example's `until` and `end`.
 */
export const CLOSURE_CARD_EXPIRES = new Date("2027-10-18T00:00:00+02:00");

/**
 * The cards that describe a state with a stated end, and that end (#473, #474; the closure card had none from
 * 2026-12-14 to 2026-12-28, while its answer named no end). Past it a card would
 * answer a "right now" question with something that is over, so the connect page leaves it out — judged with
 * the REQUEST's clock (`connectExamples`), not at build time — until it is asked of production again and
 * replaced or reworded (then its constant moves).
 */
export const CARD_EXPIRES: Readonly<Partial<Record<LiveExample["key"], Date>>> = {
  kiel: KIEL_CARD_EXPIRES,
  citywork: CITYWORK_CARD_EXPIRES,
  closure: CLOSURE_CARD_EXPIRES,
};

/** The cards the connect page renders at `now`: `CONNECT_EXAMPLES` without a card whose stated end has passed. */
export function connectExamples(now: Date): readonly LiveExample[] {
  return CONNECT_EXAMPLES.filter((e) => {
    const end = CARD_EXPIRES[e.key];
    return end === undefined || now.getTime() < end.getTime();
  });
}

/** Every value still waiting for a production answer, as `<example>.<value>`. */
export function pendingValues(): readonly string[] {
  return LIVE_EXAMPLES.flatMap((e) => Object.entries(e.values).filter(([, v]) => v === TODO_VALUE).map(([k]) => `${e.key}.${k}`));
}

/** The proper names an example's question and answer may carry, by placeholder. */
export function namesOf(e: LiveExample): Readonly<Record<string, string>> {
  return { ...(e.name === undefined ? {} : { name: e.name }), ...(e.names ?? {}) };
}
