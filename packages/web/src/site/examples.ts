/**
 * The daily moments and the tool catalogue the home prints (#379). The
 * QUESTIONS live in the copy deck (`day.moments.*`); this file binds each to
 * the tool that answers it, which is an identifier and not copy, to what
 * production ANSWERED to it, and to the live tile the moment carries.
 *
 * Every example must be TRUE on prod when it was asked, and is dated: no
 * scheduled bus or tram board (`get_departures` has no timetable until #399
 * ships), so the bus and tram moment asks for the nearest station and two
 * stations' boards — what the feeds already answer.
 *
 * The tool catalogue is still typed here; Phase 3 reads it from the server at
 * build (`src/generated/`).
 */
import type { MessageKey } from "../i18n/index.js";
import type { AskKey } from "../lib/ask.js";
import type { EmbeddedTileId, PendingTileId } from "../lib/tiles.js";
import { isRetired } from "./example-ledger.js";
import type { SignKind } from "./signs.js";

export type MomentKey = "commute" | "bus" | "station" | "driving" | "jam" | "parking" | "charging" | "places" | "watch";

/** One, two or three of a kind — a moment's questions, in the deck's order (`q1`, `q2`, `q3`). */
export type UpToThree<T> = readonly [T] | readonly [T, T] | readonly [T, T, T];

export type Moment = {
  readonly key: MomentKey;
  /** The live figure that proves the moment — one embedded tile — or null when nothing live proves it yet. */
  readonly tile: EmbeddedTileId | null;
  /** A second live tile under the first (#423: fuel beside the motorway reports). */
  readonly extra?: EmbeddedTileId;
  /** A slot the page renders ONLY when that tile is live (the bus and tram board, #399). */
  readonly pending?: PendingTileId;
  /** The German traffic sign the moment's card carries beside its title (owner 2026-10-05). */
  readonly sign: SignKind;
  /** The tool that answers each question of the copy deck (`day.moments.<key>.q*`), in order. */
  readonly tools: UpToThree<string>;
  /** What production answered to each question, shortened (`day.moments.<key>.a1|a2|a3`) — see `MomentAnswer`. One per tool. */
  readonly answers: UpToThree<MomentAnswer>;
  /**
   * #746: the first question is the one the MCP engine asks itself every 15 minutes (viafrei-mcp,
   * the same tool and arguments): the moment then shows that LIVE answer (`LiveAsk`), and the recorded one is its fallback.
   * Never fuel and never a watch — the engine asks neither, by construction.
   */
  readonly live?: AskKey;
};

/**
 * One real answer to one example question (owner 2026-10-05: "add there also
 * responses", then "All example requests must have the right response! Not
 * only first."), asked of the production server mcp.viafrei.de with the
 * question's own tool and arguments, one call per question, read-only except
 * the three watches (which a session's end removes). The WORDS are copy, one
 * per language (`msg`); the figures and proper names are the answer's and live
 * here, the same in every language. `asOf` is the answer's own "Stand",
 * Europe/Berlin — for a fuel price the moment it was asked, the price's own
 * report time riding as `reported`. `credits` are the register lines of the
 * sources the quoted figures rest on (a place-resolution source the excerpt
 * does not quote is left out, as on /connect); they render verbatim and German.
 *
 * #746 (owner 2026-10-15, "restore every removed example"), ASKED OF PRODUCTION
 * (mcp.viafrei.de, serverInfo 2.1.23) on 2026-10-16 between 21:13 and 21:19
 * Europe/Berlin, one call per question, every call with `language: "de"`, the
 * raw answers kept outside the repository as the session's evidence. Every
 * question removed by v1.8.16 (7a58b520, the nine third questions and two fuel
 * requests) and v1.8.18 (55281d44, seven second questions) is back, so every
 * moment carries three again; the page budget that rotated them off is 500 KB
 * now (#742). Each answer below is the one production gave that evening, and
 * a sentence of the deck was rewritten in all seven languages wherever the
 * answer said something else than the old one (each entry says so). Three
 * changes of the questions themselves, each said again at its entry:
 *   - the Nürnberg diesel (driving q3 until v1.8.16) is a fuel request now: a
 *     Tankerkönig figure stands only in the fuel fold, never in a moment, so the
 *     driving moment asks a new third question of its own domain (the A2's
 *     roadworks over the weekend, `find_roadworks_ahead`);
 *   - the Fulda pharmacies are asked with today's schema (`find_poi {name, in,
 *     category}`) and the watches with `kind`/`key`;
 *   - the Hilden Supercharger is not in the first five fast chargers by
 *     Hilden any more, so it was asked with `limit: 10` (it is the tenth).
 *
 * Re-asked on 2026-11-02 (2.5.4) between about 13:58 and 14:23 Europe/Berlin, on
 * production, once per question, `language` "de", the same tools and arguments
 * (each entry names any deviation); every Stand is that day's, and each sentence
 * the answer no longer matched is rewritten in all 22 languages.
 * `test/example-freshness.test.ts` fails a recorded answer older than 14 days
 * against the real clock: the release re-asks them, never the build.
 *
 * Re-asked on 2026-11-30 in daytime, on production, once per question (owner decision 2026-11-30, option A): the main
 * app's reviewed recording of that day (2.6.63), carried here moment by moment with its words in all 22 languages; each
 * answer's comment quotes it. What follows is the history before it.
 *
 * Re-asked on 2026-11-18 between 14:28 and 14:31 Europe/Berlin, on production, once per question, `language`
 * "de", the same tools and arguments (the A2 weekend is 21./22.11.). Every answer whose sentence still holds took
 * that day's figures and Stand (the per-entry comments above still quote the 02.11 answers). Answers the sentence no
 * longer fitted (bus a2, station a1, driving a1, jam a1/a2) were reworded in all 22 languages to that day's answer (asked
 * 14:40-14:52); station a3 took ICE 706, the next ICE to leave. Asked again
 * 14:39-14:53 with up to five candidates each (the same board or road later, or another station or road): commute a2
 * moved to Leipzig Hbf and bus a3 to Dresden Hbf (the question's place name swapped in every language); the others
 * found none that fits its sentence. commute a1 now says "mehr als in der Stunde davor" (the region card's sentence).
 */
export type MomentAnswer = {
  readonly values: Readonly<Record<string, string>> & { readonly asOf: string };
  /** Proper names the answer carries, rendered `translate="no"` (#449). */
  readonly names: Readonly<Record<string, string>>;
  readonly credits: readonly string[];
  /** The first answer goes on (`day.moments.<key>.a1more`), shown at the top of the fold: the card shows a glance, not a wall. */
  readonly more?: true;
};

/** The deck key of a moment's answer to question `i` (1-based). */
export const answerKey = (m: Moment, i: 1 | 2 | 3): MessageKey => `day.moments.${m.key}.a${String(i)}` as MessageKey;

/** The deck key of a moment's question `i` (1-based). */
export const questionKey = (m: Moment, i: 1 | 2 | 3): MessageKey => `day.moments.${m.key}.q${String(i)}` as MessageKey;

const FUEL = ["tankerkoenig"] as const;

/**
 * "Ihr Tag mit ViaFrei" (#379, owner 2026-10-03, second ask; #430-#432 added jam,
 * places and watch on 2026-10-04): nine daily moments, in the order of a day.
 * Every question is answered by the named tool, and its answer is printed under it.
 */
export const MOMENTS: readonly Moment[] = [
  {
    key: "commute", sign: "stop", tile: "punctuality", live: "transit", tools: ["check_transit_disruption", "get_train_departures", "get_train_departures"],
    answers: [
      // check_transit_disruption {region: "Hamburg"}, re-asked 2026-12-14 11:44: 5 % of the observed trips late at least once (46 of 942 in the last 30 minutes), 0 trips skipping a stop. Stand 11:44. Reworded: no trip skips a stop now.
      { values: { share: "5", late: "46", trips: "942", asOf: "14.12.2026, 11:44" }, names: { }, credits: ["delfi_rt_sa", "delfi_rt_tu"] },
      // get_train_departures {station: "Hannover Hbf"}, re-asked 2026-12-14 11:45: "11:22 ICE 555 → Berlin Ostbahnhof, Gleis 12 (statt 8), +30 min (ca. 11:52)" and "11:35 S5 → Hannover Flughafen, Gleis 2, +14 min". Stand 11:45. Reworded: the second train is late too.
      { values: { t1: "11:22", p1: "12", delay: "30", exp: "11:52", l2: "S5", t2: "11:35", delay2: "14", asOf: "14.12.2026, 11:45" }, names: { l1: "ICE 555", d1: "Berlin Ostbahnhof", d2: "Hannover Flughafen" }, credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"] },
      // get_train_departures {station: "Köln Hbf", duration_min: 60}, re-asked 2026-12-14 11:45: ten departures shown up to 11:46, none cancelled; the largest delay "11:41 RE7 → Krefeld Hbf, +42 min". Stand 11:45. Reworded: no train is cancelled now.
      { values: { n: "10", last: "11:46", delay: "42", asOf: "14.12.2026, 11:45" }, names: { l1: "RE7", d1: "Krefeld Hbf" }, credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"] },
    ],
  },
  {
    key: "bus", sign: "stop", tile: null, pending: "transit", tools: ["find_nearby", "get_train_departures", "get_train_departures"],
    answers: [
      // find_nearby {place: "Kölner Dom", categories: ["station"]}, re-asked 2026-12-14 11:45: "Bahnhöfe: Köln Hbf (0,2 km); Köln Hansaring; Köln Messe/Deutz".
      { values: { km: "0", kmd: "2", asOf: "14.12.2026, 11:45" }, names: { s1: "Köln Hbf", s2: "Köln Hansaring", s3: "Köln Messe/Deutz" }, credits: ["db_stada", "delfi_static", "osm"] },
      // get_train_departures {station: "Frankfurt (Main) Hauptwache"}, re-asked 2026-12-14 11:45: "11:45 S5 → Frankfurt (Main) Süd, Gleis 2, +1 min" and "11:45 S5 → Bad Homburg, Gleis 3, +2 min"; no departure shown is more than 2 min late. Stand 11:45. Reworded: no notable delay now.
      { values: { l1: "S5", t1: "11:45", p1: "2", delay1: "1", l2: "S5", t2: "11:45", delay2: "2", asOf: "14.12.2026, 11:45" }, names: { d1: "Frankfurt (Main) Süd", d2: "Bad Homburg" }, credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"] },
      // get_train_departures {station: "Leipzig Hbf"}, re-asked 2026-12-14 11:35: of ten departures eight late — among them "S3 → Halle-Nietleben, Gleis 2, +36 min" and "S4 → Wurzen, Gleis 1, +30 min" — and two on time (RB13, RB22). Stand 11:35.
      { values: { late: "8", total: "10", dl1: "36", p1: "2", dl2: "30", n: "2", asOf: "14.12.2026, 11:35" }, names: { l1: "S3", d1: "Halle-Nietleben", l2: "S4", d2: "Wurzen" }, credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"] },
    ],
  },
  {
    key: "station", sign: "train", tile: "lifts", extra: "station", tools: ["check_station_facilities", "check_station_facilities", "get_train_departures"],
    answers: [
      // check_station_facilities {station: "Köln Hbf", facility: "elevator"}, re-asked 2026-12-14 11:32: 7 of 7 lifts with a known status in service, 1 with no status (Gleis 8/9); 8 lifts. Stand 11:32.
      { values: { working: "7", total: "8", asOf: "14.12.2026, 11:32" }, names: { station: "Köln Hbf" }, credits: ["db_fasta", "delfi_static", "mobilithek_openstation_netex", "mobilithek_openstation_siri_fm"] },
      // check_station_facilities {station: "Erlangen", facility: "elevator"}, re-asked 2026-12-14 11:43: "Aufzug zu Gleis 2/3: in Betrieb". Stand 11:43.
      { values: { platforms: "2/3", asOf: "14.12.2026, 11:43" }, names: { station: "Erlangen" }, credits: ["db_fasta", "delfi_static"] },
      // get_train_departures {station: "Nürnberg Hbf", duration_min: 120, categories: ["ICE"]}, re-asked 2026-12-14 11:45: first "11:25 ICE 1005 → München, Gleis 8, +65 min"; two ICEs cancelled (ICE 785, ICE 2813). Stand 11:45.
      { values: { t: "11:25", p: "8", delay: "65", asOf: "14.12.2026, 11:45" }, names: { train: "ICE 1005", dest: "München" }, credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"] },
    ],
  },
  {
    key: "driving", sign: "autobahn", tile: "reports", extra: "fuel", live: "roads", tools: ["check_autobahn_traffic", "find_roadworks_ahead", "find_roadworks_ahead"],
    answers: [
      // check_autobahn_traffic {roads: ["A8"]}, re-asked 2026-12-14 11:21: one jam, "Am Waisenrain - Pforzheim-Ost", direction Stuttgart (towards München), +8 min; 2 closures, 59 roadworks. Stand 11:21.
      { values: { closures: "2", works: "59", delay: "8", asOf: "14.12.2026, 11:21" }, names: { a: "Am Waisenrain", b: "Pforzheim-Ost" }, credits: ["mobilithek_ald_14d", "autobahn", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern", "dwd", "dwd_road"], more: true },
      // find_roadworks_ahead {road: "A7"}, re-asked 2026-12-14 11:21: "Im Zeitraum 14.12.2026–21.12.2026 87 Baustellen" (first 20 shown), the first until 27.07.2029. Stand 11:21.
      { values: { count: "87", from: "14.12.2026", to: "21.12.2026", until: "27.07.2029", asOf: "14.12.2026, 11:21" }, names: { }, credits: ["mobilithek_ald_14d", "autobahn", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"] },
      // find_roadworks_ahead {road: "A2", from: "2026-12-19", to: "2026-12-20", limit: 1}, re-asked 2026-12-14 11:21: "Im Zeitraum 19.12.2026–20.12.2026 27 Baustellen"; the first (Sperrung der Abfahrten zur A43 Richtung Wuppertal) until 31.12.2026, 19:00. Stand 11:21.
      { values: { count: "27", from: "19.12.2026", to: "20.12.2026", until: "31.12.2026", asOf: "14.12.2026, 11:21" }, names: { }, credits: ["mobilithek_ald_14d", "autobahn", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast"] },
    ],
  },
  // #430: jams incl. the motorways inside the cities — city streets are not in the
  // open data yet (#427 requests them), and the limit line says so. #520: the
  // moment's live tile is the jams the police report now in the ten largest
  // cities, counted as check_road_status {place} counts them.
  {
    key: "jam", sign: "autobahn", tile: "jams", tools: ["check_autobahn_traffic", "check_autobahn_traffic", "check_road_status"],
    answers: [
      // check_autobahn_traffic {roads: ["A3"]}, re-asked 2026-12-14 11:21: 3 jams, 5 closures, 102 roadworks on the whole A3; the top jam "Niedernhausen - Wiesbadener Kreuz", direction Frankfurt, +27 min; none between Frankfurt and Würzburg. Stand 11:21.
      { values: { jams: "3", delay: "27", closures: "5", works: "102", asOf: "14.12.2026, 11:21" }, names: { a: "Niedernhausen", b: "Wiesbadener Kreuz", dir: "Frankfurt" }, credits: ["mobilithek_ald_14d", "autobahn", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern", "mobilithek_los_nrw", "mobilithek_los_nrw_lanes", "dwd", "dwd_road"], more: true },
      // check_autobahn_traffic {roads: ["A1", "A3", "A4"]}, re-asked 2026-12-14 11:14: A1 4 jams, A3 3, A4 6 = 13; at Köln the A4 "Köln-Heumar - Rodenkirchener Brücke", direction Aachen, +7 min. Reworded: on the A4, towards Aachen.
      { values: { road: "A4", delay: "7", n: "13", asOf: "14.12.2026, 11:14" }, names: { a: "Köln-Heumar", b: "Rodenkirchener Brücke", dir: "Aachen" }, credits: ["autobahn", "bast_lcl", "bkg_gvisys", "dwd", "mobilithek_ald_14d", "mobilithek_bab_messages", "mobilithek_los_nrw", "mobilithek_los_nrw_lanes", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern", "mobilithek_roadworks_nrw_lvz", "mobilithek_sperrinfosys_sn", "mobilithek_traffic_sh"] },
      // check_road_status {road: "A7", horizon_days: 1, limit: 11}, re-asked 2026-12-14 11:21: amber, 0 closed, 77 restricted. Stand 11:21. Reworded: no closure in this answer now.
      { values: { n: "77", asOf: "14.12.2026, 11:21" }, names: { }, credits: ["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_bab_messages", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"] },
    ],
  },
  {
    key: "parking", sign: "parking", tile: "lorry", extra: "carparks", live: "parking", tools: ["find_parking", "find_parking", "find_parking"],
    answers: [
      // find_parking {place: "Köln Hbf", kind: "car_park"}, re-asked 2026-12-14 11:43: "Am Dom — 220 Plätze, 0 frei, voll" and "Philharmonie — 459 Plätze, 301 frei". Stand 11:43.
      { values: { f1: "0", t1: "220", f2: "301", t2: "459", asOf: "14.12.2026, 11:43" }, names: { p1: "Am Dom", p2: "Philharmonie" }, credits: ["mobilithek_park_koeln_static", "mobilithek_park_koeln_dyn", "mobilithek_park_nrw_parken", "osm", "db_stada"] },
      // find_parking {road: "A9", kind: "truck"}, re-asked 2026-12-14 ~11:45: the same three Autohöfe first, no occupancy published (102 in scope).
      { values: { asOf: "14.12.2026, 11:45" }, names: { p1: "24-TOTAL Autohof Leipzig Flughafen", p2: "Aral Autohof Bad Berneck", p3: "Aral Autohof Zorbau" }, credits: ["mobilithek_truckpark_static_geonutzv", "osm", "bast_lcl"] },
      // find_parking {place: "Essen Hbf", kind: "park_and_ride"}, re-asked 2026-12-14 ~11:45: "Essen West S — P+R, 2,5 km" and "Essen Frohnhausen S — P+R, 3,5 km", no occupancy published.
      { values: { k1: "2", k1d: "5", k2: "3", k2d: "5", asOf: "14.12.2026, 11:45" }, names: { p1: "Essen West S", p2: "Essen Frohnhausen S" }, credits: ["vrr_park_ride", "mobilithek_park_nrw_pr", "osm", "db_stada"] },
    ],
  },
  {
    key: "charging", sign: "charging", tile: "charging", live: "charging", tools: ["find_charging_station", "find_charging_station", "find_charging_station"],
    answers: [
      // find_charging_station {place: "Leipzig", min_power_kw: 150}, re-asked 2026-12-14 11:36: "2. Friedrich-Ebert-Str. 51, 04109 Leipzig (Stadtwerke Leipzig GmbH) — 1,1 km, bis 170 kW", from the register, no status.
      { values: { kw: "170", asOf: "14.12.2026, 11:36" }, names: { site: "Stadtwerke Leipzig GmbH", address: "Friedrich-Ebert-Str. 51, 04109 Leipzig" }, credits: ["mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "mobilithek_afir_eround_dyn", "mobilithek_afir_eround_stat", "mobilithek_afir_lichtblick_stat", "mobilithek_afir_tesla_dyn", "mobilithek_afir_tesla_stat", "bnetza_lsr", "bkg_gvisys"], more: true },
      // find_charging_station {place: "Ingolstadt", min_power_kw: 150}, re-asked 2026-12-14 11:36: DE*EWE Nürnberger Straße 12 (150 kW) and Eviny Frühlingstraße 31 (400 kW) still listed with no current status.
      { values: { kw1: "150", kw2: "400", asOf: "14.12.2026, 11:36" }, names: { op1: "DE*EWE", a1: "Nürnberger Straße 12, 85055 Ingolstadt", s2: "Eviny Germany Ingolstadt Frühlingstraße", a2: "Frühlingstraße 31, 85055 Ingolstadt" }, credits: ["mobilithek_afir_chargecloud_stat", "mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "mobilithek_afir_enbw_stat", "mobilithek_afir_eround_dyn", "mobilithek_afir_eround_stat", "mobilithek_afir_ewe_dyn", "mobilithek_afir_ewe_stat", "mobilithek_afir_vaylens_dyn", "mobilithek_afir_vaylens_stat", "bnetza_lsr", "ocpdb_chargecloud", "bkg_gvisys"] },
      // find_charging_station {place: "Hilden", min_power_kw: 150, limit: 10}, re-asked 2026-12-14 11:36: "Nordpark 2-4, 40724 Hilden (Tesla, Inc.) — bis 250 kW, … Status von 04:52 — möglicherweise veraltet".
      { values: { kw: "250", t: "14.12., 04:52", asOf: "14.12.2026, 11:36" }, names: { brand: "Tesla", address: "Nordpark 2-4, 40724 Hilden" }, credits: ["mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "mobilithek_afir_ewe_dyn", "mobilithek_afir_ewe_stat", "mobilithek_afir_road_stat", "mobilithek_afir_tesla_dyn", "mobilithek_afir_tesla_stat", "bnetza_lsr", "geonames"] },
    ],
  },
  // #431: a thing by its NAME to its address, and a coordinate back to words.
  {
    key: "places", sign: "info", tile: null, tools: ["describe_location", "find_poi", "find_poi"],
    answers: [
      // describe_location {lat: 50.1109, lon: 8.6821}, re-asked 2026-12-14 ~11:46: "Braubachstraße 41, 60311 Frankfurt am Main (10 m)"; "Anschlussstelle: Frankfurt-Miquelallee (A66) (2,9 km)".
      { values: { m: "10", km: "2", kmd: "9", asOf: "14.12.2026, 11:46" }, names: { address: "Braubachstraße 41, 60311 Frankfurt am Main", junction: "Frankfurt-Miquelallee" }, credits: ["bast_lcl", "bkg_gvisys", "osm", "uba_umweltzonen"] },
      // find_poi {name: "Apotheke", in: "Fulda"}, re-asked 2026-12-14 ~11:46: the same three first, "22 Treffer"; OSM-Stand 2026-10-27.
      { values: { osm: "27.10.2026", asOf: "14.12.2026, 11:46" }, names: { p1: "Apotheke am Heertor", a1: "Rabanusstraße 1a, 36037 Fulda", p2: "Apotheke im Emaillierwerk (Dr. Wagner Apotheken)", a2: "Am Emaillierwerk 1, 36043 Fulda", p3: "Apotheke im Zitronenfalter", a3: "St.-Vinzenz-Straße 70, 36041 Fulda" }, credits: ["osm"] },
      // find_poi {name: "Elbphilharmonie", in: "Hamburg"}, re-asked 2026-12-14 ~11:46: "Elbphilharmonie, Platz der Deutschen Einheit 1, 20457 Hamburg"; OSM-Stand 2026-10-27.
      { values: { osm: "27.10.2026", asOf: "14.12.2026, 11:46" }, names: { poi: "Elbphilharmonie", address: "Platz der Deutschen Einheit 1, 20457 Hamburg" }, credits: ["osm"] },
    ],
  },
  // #432: what a watch can report — a closure lifted on a road, a region's late share crossing a
  // threshold, a DWD warning. The answers are the confirmations watch_situation returned on production
  // (re-asked 2026-11-16, 12:40-12:41; each watch stopped again with stop_watch right after), asked with the
  // `kind`/`key` schema: the A7 with condition {event: "reopen"}, the region by its AGS 05315 (Köln) with
  // {late_share: 0.25}, the weather by the place name "Köln", which the server resolved to the DWD warn cell
  // 705315101 (Köln-Innenstadt). A watch runs three hours now. Never asked by the site's engine: a watch is a write.
  {
    key: "watch", sign: "warning", tile: null, tools: ["watch_situation", "watch_situation", "watch_situation"],
    answers: [
      // watch_situation {kind: "road", key: "A7", condition: {event: "reopen"}}, re-asked 2026-12-14 12:00 and stopped with stop_watch at 12:01 (a watch is a write): runs until 15:00, 1 of 10 used.
      { values: { road: "A7", until: "14.12., 15:00", used: "1", asOf: "14.12.2026, 12:00" }, names: { }, credits: ["viafrei_watch"] },
      // watch_situation {kind: "region", key: "05315", condition: {late_share: 0.25}}, re-asked 2026-12-14 12:01, stopped at 12:01: runs until 15:01.
      { values: { ags: "05315", pct: "25", until: "14.12., 15:01", asOf: "14.12.2026, 12:01" }, names: { city: "Köln" }, credits: ["viafrei_watch"] },
      // watch_situation {kind: "weather", key: "Köln"}, re-asked 2026-12-14 12:01, stopped at 12:01: the weather at 50.938107,6.957068, DWD warnings from level 2, runs until 15:01.
      { values: { cell: "50.938107,6.957068", until: "14.12., 15:01", asOf: "14.12.2026, 12:01" }, names: { city: "Köln" }, credits: ["viafrei_watch", "bkg_gvisys"] },
    ],
  },
];

/**
 * The example requests under the fuel tile (owner 2026-10-05: "add some
 * request/reasons"): what a driver asks and a short reason why it is worth
 * asking. The ANSWER is live (owner decision 2026-12-02, viafrei-web#13): no
 * recorded price, station or time is kept here; the page's script asks the
 * area-bounded `listFuelOptions` at the question's point when a person looks
 * (`blocks/example-fuel.ts`, `EXAMPLE_FUEL`), and the answer names its own
 * time and carries the Tankerkönig line and the MTS-K note as the API gives
 * them. Consumer information only (MTS-K).
 */
export type FuelAskKey = "goerlitz" | "muenchen" | "leipzig" | "nuernberg";
export type FuelAsk = { readonly key: FuelAskKey; readonly tool: "find_cheapest_fuel"; readonly answer: { readonly credits: readonly string[] } };

/** One fuel request under the fuel tile: find_cheapest_fuel's question, answered live, credited to Tankerkönig. */
const fuelAsk = (key: FuelAskKey): FuelAsk => ({ key, tool: "find_cheapest_fuel", answer: { credits: FUEL } });

export const FUEL_ASKS: readonly FuelAsk[] = [fuelAsk("goerlitz"), fuelAsk("muenchen"), fuelAsk("leipzig"), fuelAsk("nuernberg")];

/**
 * The fuel requests the home renders: those `RETIRED_FUEL` does not hold off (data-steward Verdict 2, at
 * most three Tankerkönig examples on the whole site — Görlitz here, Köln and Würzburg on /connect).
 */
export const HOME_FUEL_ASKS: readonly FuelAsk[] = FUEL_ASKS.filter((f) => !isRetired(`fuel:${f.key}`));

/** The traffic signs each tool group's panel carries (owner 2026-10-05). */
export const TOOL_GROUP_SIGNS: Readonly<Record<keyof typeof TOOL_GROUPS, readonly SignKind[]>> = {
  roads: ["autobahn"],
  rail: ["train"],
  transit: ["stop"],
  energy: ["charging", "fuel"],
  places: ["info"],
  rules: ["warning"],
};

/** The tool catalogue by domain. Every tool the server serves is in exactly one group — held equal to `src/generated/catalogue.json` by `test/moment-answers.test.ts`. */
export const TOOL_GROUPS: Readonly<Record<"roads" | "rail" | "transit" | "energy" | "places" | "rules", readonly string[]>> = {
  roads: ["check_autobahn_traffic", "check_road_status", "find_roadworks_ahead", "find_parking", "watch_situation", "stop_watch"],
  rail: ["get_train_departures", "check_station_facilities", "describe_station"],
  transit: ["get_departures", "check_transit_disruption", "find_sharing"],
  energy: ["find_charging_station", "find_cheapest_fuel", "find_fuel_station", "find_hydrogen_station"],
  places: ["find_place", "find_address", "find_nearby", "find_poi", "describe_location"],
  rules: ["get_driving_rules", "check_weather_warnings", "find_speed_cameras"],
};
