/**
 * Real answers on the connect page (#472, extended for the v1.8.1
 * integrations): what each integration answers, shortened, with the moment the
 * data was read and the credit lines the answer carried.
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
 * Each carries `recheck`: after the v1.8.1 (or v1.8.2) deploy, ask production the same
 * question and either confirm the figures still describe that answer's shape
 * or replace them (and the "Stand") with production's — then drop the flag.
 * `recheckAfterDeploy()` is the list, and `test/live-examples.test.ts` pins it.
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
import type { MessageKey } from "../i18n/index.js";
import { isRetired } from "./example-ledger.js";
import type { SignKind } from "./signs.js";

/** The placeholder a value carries until it is read off a production answer. */
export const TODO_VALUE = "TODO-VALUE";

export type LiveKey =
  | "stadtbahn" | "bikes"
  | "lift" | "alert" | "enbw" | "ecomove" | "ocpdb" | "lsr" | "charger" | "hamburg" | "hhworks" | "muenster" | "carpark"
  | "motorway" | "citywork" | "landroad" | "saxony" | "bwroad" | "roadworks" | "kiel"
  | "truckstop" | "lorry" | "parkride" | "platform" | "train" | "region" | "tomorrow" | "closure" | "weather"
  | LiveFuelKey;
/** The fuel cards: answered live (owner decision 2026-12-02), so the deck holds their question and title only. */
export type LiveFuelKey = "fuelcity" | "fuelroad" | "fuelland";
/** A card whose answer is recorded: the deck holds its title, question, answer and note. */
export type RecordedKey = Exclude<LiveKey, LiveFuelKey>;
export type RecordedExample = LiveExample & { readonly key: RecordedKey };
export const isRecorded = (e: LiveExample): e is RecordedExample => e.domain !== "fuel";

/**
 * The domain a card shows — the examples page (#747) groups by it: bus, train and station
 * (`transit`), a place to park (`parking`), a place to charge (`charging`), a fuel price (`fuel`), and the
 * road itself — closures, roadworks, weather (`roads`).
 */
export const DOMAINS = ["transit", "parking", "charging", "fuel", "roads"] as const;
export type Domain = (typeof DOMAINS)[number];

export type LiveExample = {
  readonly key: LiveKey;
  /** What the card shows: the examples page's group (#747). */
  readonly domain: Domain;
  /** The release whose feed or answer the card was added for. */
  readonly added: `v${number}.${number}.${number}`;
  /** The tool that gave the answer — an identifier, not copy. */
  readonly tool: string;
  /** The German traffic sign the answer's card carries beside its title (owner 2026-10-05). */
  readonly sign: SignKind;
  /** The question, `{name}` standing for `name` (rendered untranslated). */
  readonly question: MessageKey;
  /** A proper name the question and the answer carry, never translated; it heads the answer. */
  readonly name?: string;
  /** Further proper names, by placeholder, wherever the question or the answer uses them — never translated. */
  readonly names?: Readonly<Record<string, string>>;
  /** The credit lines the answer carried: register ids, rendered verbatim and German from the catalogue. */
  readonly credits: readonly string[];
  /** The figures of ONE answer, by the deck's placeholder name. */
  readonly values: Readonly<Record<string, string>>;
  /**
   * The publisher's message text, unchanged, for a source whose terms bind the text itself (the RVWD condition of
   * `mobilithek_traffic_bw`, #454 C1): every language's answer must contain it verbatim, or the example may not exist.
   * `test/live-examples.test.ts` refuses such an example without it.
   */
  readonly verbatim?: string;
  /** Read off a recording, not production: to be re-checked against production after the deploy that enables the feed. */
  readonly recheck?: "v1.8.1" | "v1.8.2" | "v1.8.9" | "v1.8.10" | "v1.9.14";
};

/** A fuel card (v1.8.2): its question, answered LIVE (owner decision 2026-12-02, `blocks/example-fuel.ts`); no recorded figure or name. */
const fuelCard = (key: LiveFuelKey, question: MessageKey): LiveExample => ({
  key,
  domain: "fuel",
  added: "v1.8.2",
  tool: "find_cheapest_fuel",
  sign: "fuel",
  question,
  credits: ["tankerkoenig"],
  names: {},
  values: {},
});

export const LIVE_EXAMPLES: readonly LiveExample[] = [
  {
    key: "stadtbahn",
    domain: "transit",
    added: "v1.8.16",
    tool: "check_station_facilities",
    sign: "info",
    question: "connectPage.live.stadtbahn.q",
    // check_station_facilities {station: "Frankfurt (Main) Hbf", facility: "escalator"}, re-asked 2026-12-14 11:49: 11 of 41 escalators with a known status out of service (1 unknown, 42 reported), among them 2 in Wartung and 4 im Umbau. Stand 11:49. Reworded: the two reasons no longer add up to all that are out. The key stays `stadtbahn` (the ledger keeps it); a station of the Bahn's own FaSta data, as the data steward allows.
    credits: ["db_fasta", "delfi_static"],
    names: { station: "Frankfurt (Main) Hbf" },
    values: { out: "11", total: "42", maint: "2", rebuild: "4", asOf: "14.12.2026, 11:49" },
  },
  {
    key: "bikes",
    domain: "transit",
    added: "v1.8.16",
    tool: "find_sharing",
    sign: "info",
    question: "connectPage.live.bikes.q",
    // find_sharing {place: "Kiel Hbf"}, re-asked 2026-12-14 11:50: eight stations within 1 km; "Hauptbahnhof (Donkey Republic Kiel)" 112 m, 12 bikes. Stand 11:50. Kiel and not Köln on purpose (data steward, #486).
    credits: ["gbfs_donkey", "db_stada"],
    names: { station: "Kiel Hbf", dock: "Hauptbahnhof", operator: "Donkey Republic" },
    values: { free: "12", docks: "8", radius: "1", asOf: "14.12.2026, 11:50" },
  },
  {
    key: "lift",
    domain: "transit",
    added: "v1.8.1",
    tool: "check_station_facilities",
    sign: "info",
    question: "connectPage.live.lift.q",
    // check_station_facilities {station: "Köln Hbf", facility: "elevator"}, re-asked 2026-12-14 11:32: 7 of 7 with a known status in service, 1 with no status ("Aufzug zu Gleis 8/9 … wird nicht überwacht"); 8 lifts. Stand 11:32.
    credits: ["db_fasta", "delfi_static", "mobilithek_openstation_netex", "mobilithek_openstation_siri_fm"],
    names: { station: "Köln Hbf" },
    values: { total: "8", working: "7", platforms: "8/9", asOf: "14.12.2026, 11:32" },
  },
  {
    key: "alert",
    domain: "transit",
    added: "v1.8.1",
    tool: "check_transit_disruption",
    sign: "stop",
    question: "connectPage.live.alert.q",
    // check_transit_disruption {region: "Niedersachsen"}, re-asked 2026-12-14 11:49 (Stand 11:10): 120 alerts in force; 12 % of the trips late at least once (528 of 4.511 in the last 30 minutes). Reworded: the L133 alert ended on 12.12. and the answer names no alert text now, so the card says the count and the punctuality.
    credits: ["delfi_rt_sa", "delfi_siri_sx", "delfi_rt_tu"],
    values: { count: "120", share: "12", late: "528", trips: "4511", asOf: "14.12.2026, 11:10" },
  },
  {
    key: "enbw",
    domain: "charging",
    added: "v1.8.10",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.enbw.q",
    // find_charging_station {place: "Schumanstraße 4, Würselen", limit: 3}, re-asked 2026-12-14 11:43: "Schumanstraße 4, 52146 Würselen (ENBW) — 67 m, bis 300 kW, 0,70 €/kWh", no status. Reworded: no status at all now, so "unbekannt". The EnBW availability line stays credited: the same answer (12:16) carries a stale status for its second site, Adenauerstraße 14-16.
    credits: ["mobilithek_afir_enbw_dyn", "mobilithek_afir_enbw_stat", "bnetza_lsr", "osm"],
    names: { brand: "EnBW", address: "Schumanstraße 4, Würselen", site: "EnBW" },
    values: { kw: "300", euro: "0", cent: "70", asOf: "14.12.2026, 11:43" },
  },
  {
    key: "ecomove",
    domain: "charging",
    added: "v1.8.10",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.ecomove.q",
    // find_charging_station {place: "Schiffbeker Weg 299, Hamburg", limit: 2}, re-asked 2026-12-14 11:36: "Schiffbeker Weg 299, 22043 Hamburg (JOLT Energy) — bis 350 kW, 0,833 €/kWh, Status von 11.12. — möglicherweise veraltet". Stand 11:36.
    credits: ["mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "osm"],
    names: { site: "JOLT Energy", address: "Schiffbeker Weg 299, Hamburg" },
    values: { kw: "350", euro: "0", cent: "833", t: "11.12.", asOf: "14.12.2026, 11:36" },
  },
  {
    key: "ocpdb",
    domain: "charging",
    added: "v1.8.12",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.ocpdb.q",
    // find_charging_station {place: "Ottostraße 7, 50823 Köln", limit: 1}, re-asked 2026-12-14 12:02 (three earlier tries lost the connection): "[LIS-K] Ottostraße 7, 50823 Köln (TankE GmbH) — 52 m, CCS2 50 kW / Typ 2 22 kW, 0,49 €/kWh netto, 2 von 2 frei". Stand 12:02.
    credits: ["mobilithek_afir_chargecloud_stat", "ocpdb_chargecloud", "osm"],
    names: { address: "Ottostraße 7, 50823 Köln" },
    values: { free: "2", total: "2", kw: "50", euro: "0", cent: "49", asOf: "14.12.2026, 12:02" },
  },
  {
    key: "lsr",
    domain: "charging",
    added: "v1.8.12",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.lsr.q",
    // find_charging_station {place: "Friedrich-Ebert-Straße 51, Leipzig", limit: 1}, re-asked 2026-12-14 ~11:50: "Friedrich-Ebert-Str. 51, 04109 Leipzig (Stadtwerke Leipzig GmbH) — 19 m, bis 170 kW, laut Ladesäulenregister", no status. Stand 14.12.2026, 02:37; the answer names no other register date, so the register's Stand is that day (was 01.09.2026 from the 30.11 notes).
    credits: ["bnetza_lsr", "osm"],
    names: { address: "Friedrich-Ebert-Straße 51, Leipzig" },
    values: { m: "19", kw: "170", register: "14.12.2026", asOf: "14.12.2026, 02:37" },
  },
  {
    key: "charger",
    domain: "charging",
    added: "v1.8.1",
    tool: "find_charging_station",
    sign: "charging",
    question: "connectPage.live.charger.q",
    // find_charging_station {place: "Martin-Luther-Platz 26, Düsseldorf", limit: 2}, re-asked 2026-12-14 11:48: "2. Parkhaus Schadow Arkaden, Martin-Luther-Platz 26 (Ladenetz) — 11 Ladepunkte, 7 frei, 3 belegt, Status von 07:09 — möglicherweise veraltet".
    credits: ["mobilithek_afir_eclearing_dyn", "mobilithek_afir_eclearing_stat", "bnetza_lsr", "osm"],
    names: { address: "Martin-Luther-Platz 26, Düsseldorf", site: "Parkhaus Schadow Arkaden" },
    values: { free: "7", busy: "3", t: "14.12., 07:09", asOf: "14.12.2026, 11:48" },
  },
  {
    key: "hamburg",
    domain: "parking",
    added: "v1.8.12",
    tool: "find_parking",
    sign: "parking",
    question: "connectPage.live.hamburg.q",
    // find_parking {place: "Hamburg Jungfernstieg"}, re-asked 2026-12-14 11:46: "Alsterhaus — Parkhaus, 87 Plätze, 1 frei, Status laut Betreiber: voll" under "Diese Echtzeitdaten sind ungeprüft."
    credits: ["hamburg_parkhaeuser", "hh_parkraum", "hh_reisebusparkplaetze", "osm", "delfi_zhv"],
    names: { stop: "Jungfernstieg", park: "Alsterhaus" },
    values: { free: "1", total: "87", asOf: "14.12.2026, 11:46" },
  },
  {
    key: "hhworks",
    domain: "roads",
    added: "v1.9.14",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.hhworks.q",
    // find_roadworks_ahead {place: "Steinstraße, Hamburg"}, re-asked 2026-12-14 11:30 (the first ask answered "die API antwortet gerade nicht"): "Steinstraße, Speersort / Straßenumbau … 31.08.2026 – 01.06.2028" among 7 sites. Stand 11:26.
    credits: ["hh_bauweiser", "delfi_zhv", "geonames", "bkg_gvisys"],
    names: { street: "Steinstraße", b: "Speersort" },
    values: { from: "31.08.2026", to: "01.06.2028", asOf: "14.12.2026, 11:26" },
  },
  {
    key: "muenster",
    domain: "parking",
    added: "v1.8.12",
    tool: "find_parking",
    sign: "parking",
    question: "connectPage.live.muenster.q",
    name: "Parkhaus Stubengasse",
    // find_parking {place: "Stubengasse, Münster", kind: "car_park"}, re-asked 2026-12-14 11:53: "Parkhaus Stubengasse — 288 Plätze, 3 frei" and 18 more car parks with their occupancy.
    credits: ["muenster_pls", "osm", "bkg_gvisys", "delfi_zhv"],
    values: { free: "3", total: "288", more: "18", asOf: "14.12.2026, 11:53" },
  },
  {
    key: "carpark",
    domain: "parking",
    added: "v1.8.1",
    tool: "find_parking",
    sign: "parking",
    question: "connectPage.live.carpark.q",
    name: "Altstadt-Nord/Hbf",
    // find_parking {place: "Köln Hbf", kind: "car_park"}, re-asked 2026-12-14 11:43: "Altstadt-Nord/Hbf — Parkhaus, 550 Plätze, 200 frei" with 19 more car parks and their occupancy (the 12:13 answer of the same ask; more = its rows less this one).
    credits: ["osm", "mobilithek_park_koeln_dyn", "mobilithek_park_koeln_static", "mobilithek_park_nrw_parken", "db_stada"],
    values: { free: "200", total: "550", more: "19", asOf: "14.12.2026, 11:43" },
  },
  {
    key: "motorway",
    domain: "roads",
    added: "v1.8.9",
    tool: "check_road_status",
    sign: "autobahn",
    question: "connectPage.live.motorway.q",
    // check_road_status {road: "A6"}, re-asked 2026-12-14 11:39: closures first — "Ersatzneubau … AS Frankenthal" since 20.03.2025. Stand 11:39. Reworded: the card names the phase's start only. Credits as the same ask answered at 12:17 (no Verkehrsmeldungen line; the LCL and BKG lines).
    credits: ["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"],
    names: { place: "Frankenthal" },
    values: { from: "20.03.2025", asOf: "14.12.2026, 11:39" },
  },
  {
    key: "citywork",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_road_status",
    sign: "warning",
    question: "connectPage.live.citywork.q",
    // check_road_status {place: "Schiffbauerdamm, Berlin"}, re-asked 2026-12-14 11:31: the first row "Vollsperrung beider Fahrbahnen … bis 22.12.2028, 00:00 · 300 m". Stand 11:31.
    credits: ["berlin_planb", "mobilithek_traffic_berlin", "osm"],
    names: { city: "Schiffbauerdamm, Berlin" },
    values: { to: "22.12.2028", asOf: "14.12.2026, 11:31" },
  },
  {
    key: "landroad",
    domain: "roads",
    added: "v1.8.2",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.landroad.q",
    // find_roadworks_ahead {road: "L1025"}, re-asked 2026-12-14 11:47: one site "bei 50.865, 10.622 · 04.05.2026 – 04.05.2028". Stand 11:47.
    credits: ["mobilithek_roadworks_ald_th"],
    names: { site: "50.865, 10.622" },
    values: { from: "04.05.2026", to: "04.05.2028", asOf: "14.12.2026, 11:47" },
  },
  {
    key: "saxony",
    domain: "roads",
    added: "v1.8.2",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.saxony.q",
    // find_roadworks_ahead {road: "S95"}, re-asked 2026-12-14 ~11:48: one site "bei 51.092, 13.839 · 27.11.2026 – 22.12.2026". Stand 09:14.
    credits: ["mobilithek_roadworks_ald_sn", "mobilithek_sperrinfosys_sn"],
    names: { site: "51.092, 13.839" },
    values: { from: "27.11.2026", to: "22.12.2026", asOf: "14.12.2026, 09:14" },
  },
  {
    key: "bwroad",
    domain: "roads",
    added: "v1.9.14",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.bwroad.q",
    // find_roadworks_ahead {road: "L1100", from: "2026-12-14", to: "2026-12-20"}, re-asked 2026-12-14 ~11:50: "Im Zeitraum 14.12.2026–20.12.2026 eine Baustelle: L1100 … bis 31.12.2029". Stand 11:45. Asked for this week now (was the coming week).
    credits: ["bemas_bw", "mobilithek_roadworks_ald_th"],
    values: { count: "1", from: "14.12.2026", to: "20.12.2026", until: "31.12.2029", asOf: "14.12.2026, 11:45" },
  },
  {
    key: "roadworks",
    domain: "roads",
    added: "v1.7.6",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.roadworks.q",
    // find_roadworks_ahead {road: "L111"}, re-asked 2026-12-14 ~11:48: one site "bei 53.656, 9.477 · 01.09.2025, 09:02 – 01.09.2027, 09:02". Stand 05:54.
    credits: ["mobilithek_roadworks_ald_ni", "mobilithek_roadworks_nlstbv"],
    names: { site: "53.656, 9.477" },
    values: { from: "01.09.2025", to: "01.09.2027", asOf: "14.12.2026, 05:54" },
  },
  {
    key: "kiel",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_road_status",
    sign: "warning",
    question: "connectPage.live.kiel.q",
    // check_road_status {place: "Kiel"}, re-asked 2026-12-14 11:44: 2 closed, 16 restricted; "Herstellung einer Fernwärme-Netzleitung · Vollsperrung … bis 19.12.2026, 00:00 · 1,8 km" still listed. Stand 11:44. KIEL_CARD_EXPIRES = that end.
    credits: ["kiel_baustellen", "sh_baustellen", "bkg_gvisys"],
    names: { city: "Kiel" },
    values: { to: "19.12.2026", asOf: "14.12.2026, 11:44" },
  },
  {
    key: "truckstop",
    domain: "parking",
    added: "v1.8.2",
    tool: "find_parking",
    sign: "lorry",
    question: "connectPage.live.truckstop.q",
    name: "BREAK Autohof Hamburg-Nordheide",
    // find_parking {lat: 53.162, lon: 10.062, kind: "truck"}, re-asked 2026-12-14 11:55: "BREAK Autohof Hamburg-Nordheide — Lkw-Parkplatz, 28 m, 142 frei".
    credits: ["osm", "mobilithek_park_bosch_dyn", "mobilithek_park_bosch_static", "mobilithek_truckpark_static_geonutzv"],
    values: { free: "142", asOf: "14.12.2026, 11:55" },
  },
  {
    key: "lorry",
    domain: "parking",
    added: "v1.7.6",
    tool: "find_parking",
    sign: "lorry",
    question: "connectPage.live.lorry.q",
    name: "Trucklounge Ecopark",
    // find_parking {place: "Emstek", limit: 3}, re-asked 2026-12-14 11:57: "2. Trucklounge Ecopark — Lkw-Parkplatz, 3,0 km, 56 frei".
    credits: ["osm", "mobilithek_park_trucklounge_occ", "mobilithek_park_trucklounge", "mobilithek_truckpark_static_geonutzv", "bkg_gvisys"],
    values: { free: "56", asOf: "14.12.2026, 11:57" },
  },
  {
    key: "parkride",
    domain: "parking",
    added: "v1.8.2",
    tool: "find_parking",
    sign: "parking",
    question: "connectPage.live.parkride.q",
    // find_parking {place: "Dortmund", kind: "park_and_ride", limit: 3}, re-asked 2026-12-14 ~11:58: "Dortmund Hbf — P+R, 0,9 km" and "Dortmund Hafen — P+R, 1,7 km", no occupancy published.
    credits: ["osm", "mobilithek_park_nrw_pr", "vrr_park_ride", "bkg_gvisys"],
    names: { p1: "Dortmund Hbf", p2: "Dortmund Hafen" },
    values: { km1: "0", kmd1: "9", km2: "1", kmd2: "7", asOf: "14.12.2026, 11:58" },
  },
  {
    key: "platform",
    domain: "transit",
    added: "v1.8.2",
    tool: "get_train_departures",
    sign: "train",
    question: "connectPage.live.platform.q",
    // get_train_departures {station: "Berlin Hbf"}, re-asked 2026-12-14 12:00 (an earlier try lost the connection): "11:21 ICE 843 → Berlin Ostbahnhof, Gleis 11, +41 min (ca. 12:02)". Stand 12:00.
    credits: ["db_stada", "delfi_static", "db_timetables"],
    names: { station: "Berlin Hbf", train: "ICE 843", dest: "Berlin Ostbahnhof" },
    values: { planned: "11:21", expected: "12:02", delay: "41", platform: "11", asOf: "14.12.2026, 12:00" },
  },
  {
    key: "train",
    domain: "transit",
    added: "v1.8.1",
    tool: "get_train_departures",
    sign: "stop",
    question: "connectPage.live.train.q",
    // get_train_departures {station: "Frankfurt (Main) Hbf", categories: ["RE", "RB"]}, re-asked 2026-12-14 12:00: "12:20 RE70 → Mannheim Hbf, Gleis 17, fällt aus"; the other nine up to 12:38 on time. Stand 12:00. Reworded: the train to Mannheim is cancelled.
    credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"],
    names: { station: "Frankfurt (Main) Hbf", dest: "Mannheim Hbf" },
    values: { line: "RE70", planned: "12:20", platform: "17", n: "9", all: "10", last: "12:38", asOf: "14.12.2026, 12:00" },
  },
  {
    key: "region",
    domain: "transit",
    added: "v1.8.2",
    tool: "check_transit_disruption",
    sign: "stop",
    question: "connectPage.live.region.q",
    // check_transit_disruption {region: "Nordrhein-Westfalen"}, re-asked 2026-12-14 11:59: 15 % late at least once (1.053 of 6.985 trips in the last 30 minutes); 59 trips skip at least one stop.
    credits: ["delfi_rt_tu"],
    values: { share: "15", late: "1053", trips: "6985", skipped: "59", asOf: "14.12.2026, 11:59" },
  },
  {
    key: "tomorrow",
    domain: "roads",
    added: "v1.8.2",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.tomorrow.q",
    // find_roadworks_ahead {road: "A7", from: "2026-12-15", to: "2026-12-15"}, re-asked 2026-12-14 11:40: "Im Zeitraum 15.12.2026–15.12.2026 73 Baustellen" (first 20 shown), the first until 27.07.2029. Stand 11:39.
    credits: ["autobahn", "mobilithek_ald_14d", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"],
    values: { count: "73", from: "15.12.2026", to: "15.12.2026", until: "27.07.2029", asOf: "14.12.2026, 11:39" },
  },
  {
    key: "closure",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_road_status",
    sign: "autobahn",
    question: "connectPage.live.closure.q",
    // check_road_status {road: "A7", limit: 11}, re-asked 2026-12-14 11:40: the first closure "A7, AS HH-Volkspark - AS HH-Othmarschen … Altonatunnel", in force since 28.02.2025, no end given. Stand 11:39. Reworded: the answer names no end now, so the card has no stated end (out of CARD_EXPIRES). Credits as the same ask answered at 12:19 (the LCL and BKG lines added).
    credits: ["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"],
    names: { a: "HH-Volkspark", b: "HH-Othmarschen" },
    values: { asOf: "14.12.2026, 11:39" },
  },
  {
    key: "weather",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_weather_warnings",
    sign: "warning",
    question: "connectPage.live.weather.q",
    name: "Oberstdorf",
    // check_weather_warnings {place: "Oberstdorf"}, re-asked 2026-12-14 11:54: two DWD warnings of level 2 in force, SCHNEEFALL (13.12. 09:00 – 15.12. 09:00) and DAUERREGEN (13.12. 11:00 – 15.12. 02:00). Reworded: warnings now.
    credits: ["dwd", "dwd_road", "bkg_gvisys"],
    values: { asOf: "14.12.2026, 11:54" },
  },
  fuelCard("fuelcity", "connectPage.live.fuelcity.q"),
  fuelCard("fuelroad", "connectPage.live.fuelroad.q"),
  fuelCard("fuelland", "connectPage.live.fuelland.q"),
];

/**
 * The cards the connect page renders: every card `RETIRED_FUEL` does not hold off (data-steward Verdict 2,
 * at most three Tankerkönig examples on the whole site).
 */
export const CONNECT_EXAMPLES: readonly LiveExample[] = LIVE_EXAMPLES.filter((e) => !isRetired(`card:${e.key}`));

/**
 * When the Kiel card stops being true (data steward, #473; replaced 2.5.4, reworded 2026-11-30): the full closure the
 * answer lists runs "bis 19.12.2026, 00:00", so the card holds to that instant (+01:00), and it answers "yes" to a
 * "right now" question. After this instant the card must be asked of production
 * again and replaced, or reworded — the test that reads it compares against the real clock on purpose. One
 * constant, and the example's own `to` value is pinned to it, so the two cannot drift apart.
 */
export const KIEL_CARD_EXPIRES = new Date("2026-12-19T00:00:00+01:00");

/**
 * When the Berlin card stops being true (#474; reworded 2026-11-30): the full closure the answer lists near the
 * Schiffbauerdamm runs "bis 22.12.2028, 00:00" Europe/Berlin (winter time, so +01:00), and the card answers "yes" to a
 * "right now" question. The same rule as the Kiel card: after this instant ask production again and replace it, or
 * reword it. Pinned to the example's `to`.
 */
export const CITYWORK_CARD_EXPIRES = new Date("2028-12-22T00:00:00+01:00");

/**
 * The cards that describe a state with a stated end, and that end (#473, #474; the closure card left on 2026-12-14,
 * when its answer stopped naming an end). Past it a card would
 * answer a "right now" question with something that is over, so the connect page leaves it out — judged with
 * the REQUEST's clock (`connectExamples`), not at build time — until it is asked of production again and
 * replaced or reworded (then its constant moves).
 */
export const CARD_EXPIRES: Readonly<Partial<Record<LiveExample["key"], Date>>> = {
  kiel: KIEL_CARD_EXPIRES,
  citywork: CITYWORK_CARD_EXPIRES,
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

/** Every example whose figures came from a recording and must be re-checked against production after the deploy. */
export function recheckAfterDeploy(): readonly string[] {
  return LIVE_EXAMPLES.filter((e) => e.recheck !== undefined).map((e) => e.key);
}

/** The proper names an example's question and answer may carry, by placeholder. */
export function namesOf(e: LiveExample): Readonly<Record<string, string>> {
  return { ...(e.name === undefined ? {} : { name: e.name }), ...(e.names ?? {}) };
}
