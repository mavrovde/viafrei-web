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
type UpToThree<T> = readonly [T] | readonly [T, T] | readonly [T, T, T];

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
 * Re-asked on 2026-12-28 between 02:17 and 02:54 Europe/Berlin, on production,
 * once per question, `language` "de"; each answer's comment quotes it and says what was reworded in all 22 languages.
 * Night answers: few trains, no jams. The weather watch asks for Berlin and the next ICE for Hannover Hbf now (each comment says why).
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
      // check_transit_disruption {region: "Hamburg"}, re-asked 2026-12-28 02:20: 2 % of the observed trips late (2 of 113 in the last 30 minutes, at night), 0 trips skipping a stop.
      { values: { share: "2", late: "2", trips: "113", asOf: "28.12.2026, 02:20" }, names: { }, credits: ["delfi_rt_sa", "delfi_rt_tu"] },
      // get_train_departures {station: "Hannover Hbf"}, re-asked 2026-12-28 02:20: "02:34 S5 → Hannover Flughafen, Gleis 2, pünktlich" and "02:38 ICE 1541 → Berlin Ostbahnhof, Gleis 10, pünktlich". Reworded: both are on time.
      { values: { t1: "02:34", p1: "2", t2: "02:38", p2: "10", asOf: "28.12.2026, 02:20" }, names: { l1: "S5", d1: "Hannover Flughafen", l2: "ICE 1541", d2: "Berlin Ostbahnhof" }, credits: ["db_stada", "delfi_static", "db_timetables"] },
      // get_train_departures {station: "Köln Hbf", duration_min: 60}, re-asked 2026-12-28 02:21: ten departures shown up to 03:11, "03:05 RB26 → Köln/Bonn Flughafen … fällt aus"; the largest delay "00:11 ICE 22 → Dortmund Hbf, +159 min". Reworded: one is cancelled (the wording of 30.11.).
      { values: { t0: "03:05", n: "10", last: "03:11", delay: "159", asOf: "28.12.2026, 02:21" }, names: { l0: "RB26", d0: "Köln/Bonn Flughafen", l1: "ICE 22", d1: "Dortmund Hbf" }, credits: ["db_stada", "delfi_static", "db_timetables"] },
    ],
  },
  {
    key: "bus", sign: "stop", tile: null, pending: "transit", tools: ["find_nearby", "get_train_departures", "get_train_departures"],
    answers: [
      // find_nearby {place: "Kölner Dom", categories: ["station"]}, re-asked 2026-12-28 02:21: "Bahnhöfe: Köln Hbf (0,2 km); Köln Hansaring (0,8 km); Köln Messe/Deutz (1,4 km)".
      { values: { km: "0", kmd: "2", asOf: "28.12.2026, 02:21" }, names: { s1: "Köln Hbf", s2: "Köln Hansaring", s3: "Köln Messe/Deutz" }, credits: ["db_stada", "delfi_static", "osm"] },
      // get_train_departures {station: "Frankfurt (Main) Hauptwache"}, re-asked 2026-12-28 02:21: "02:43 S8 → Kelsterbach, Gleis 3, pünktlich" and "02:48 S8 → Hanau Hbf, Gleis 2, pünktlich". Reworded: both are on time.
      { values: { l1: "S8", t1: "02:43", p1: "3", l2: "S8", t2: "02:48", p2: "2", asOf: "28.12.2026, 02:21" }, names: { d1: "Kelsterbach", d2: "Hanau Hbf" }, credits: ["db_stada", "delfi_static", "db_timetables"] },
      // get_train_departures {station: "Leipzig Hbf", duration_min: 120}, re-asked 2026-12-28 02:24 (the next 60 minutes held one departure): five departures up to 04:20, all on time, the first "03:20 S3 → Halle-Nietleben, Gleis 2". Reworded: none is late.
      { values: { n: "5", last: "04:20", t1: "03:20", p1: "2", asOf: "28.12.2026, 02:24" }, names: { l1: "S3", d1: "Halle-Nietleben" }, credits: ["db_stada", "delfi_static", "db_timetables"] },
    ],
  },
  {
    key: "station", sign: "train", tile: "lifts", extra: "station", tools: ["check_station_facilities", "check_station_facilities", "get_train_departures"],
    answers: [
      // check_station_facilities {station: "Köln Hbf", facility: "elevator"}, re-asked 2026-12-28 02:19: 7 of 7 lifts with a known status in service, 1 with no status (Gleis 8/9); 8 lifts.
      { values: { working: "7", total: "8", asOf: "28.12.2026, 02:19" }, names: { station: "Köln Hbf" }, credits: ["db_fasta", "delfi_static", "mobilithek_openstation_netex", "mobilithek_openstation_siri_fm"] },
      // check_station_facilities {station: "Erlangen", facility: "elevator"}, re-asked 2026-12-28 02:21: "Aufzug zu Gleis 2/3: in Betrieb".
      { values: { platforms: "2/3", asOf: "28.12.2026, 02:21" }, names: { station: "Erlangen" }, credits: ["db_fasta", "delfi_static"] },
      // get_train_departures {station: "Hannover Hbf", duration_min: 120, categories: ["ICE"]}, asked 2026-12-28 02:54: first "03:09 ICE 571 → Stuttgart Hbf, Gleis 8, pünktlich". Another station: from Nürnberg Hbf no ICE left within two hours at any ask between 02:21 and 02:52. Reworded: on time (the wording of 02.11.).
      { values: { t: "03:09", p: "8", asOf: "28.12.2026, 02:54" }, names: { train: "ICE 571", dest: "Stuttgart Hbf" }, credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"] },
    ],
  },
  {
    key: "driving", sign: "autobahn", tile: "reports", extra: "fuel", live: "roads", tools: ["check_autobahn_traffic", "find_roadworks_ahead", "find_roadworks_ahead"],
    answers: [
      // check_autobahn_traffic {roads: ["A8"]}, re-asked 2026-12-28 02:21: "A8 — Kein Stau gemeldet"; 2 closures, 40 roadworks. Reworded: no jam at night.
      { values: { closures: "2", works: "40", asOf: "28.12.2026, 02:21" }, names: { }, credits: ["mobilithek_ald_14d", "autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern", "dwd"], more: true },
      // find_roadworks_ahead {road: "A7"}, re-asked 2026-12-28 02:22: "Im Zeitraum 28.12.2026–04.01.2027 53 Baustellen" (first 20 shown), the first until 27.07.2029.
      { values: { count: "53", from: "28.12.2026", to: "04.01.2027", until: "27.07.2029", asOf: "28.12.2026, 02:22" }, names: { }, credits: ["mobilithek_ald_14d", "autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"] },
      // find_roadworks_ahead {road: "A2", from: "2027-01-02", to: "2027-01-03", limit: 1}, re-asked 2026-12-28 02:22: "Im Zeitraum 02.01.2027–03.01.2027 28 Baustellen"; the first (Sperrung der Abfahrten auf die A43 in Richtung Wuppertal) until 30.04.2027, 19:00.
      { values: { count: "28", from: "02.01.2027", to: "03.01.2027", until: "30.04.2027", asOf: "28.12.2026, 02:22" }, names: { }, credits: ["mobilithek_ald_14d", "autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_traffic_lms_berlin"] },
    ],
  },
  // #430: jams incl. the motorways inside the cities — city streets are not in the
  // open data yet (#427 requests them), and the limit line says so. #520: the
  // moment's live tile is the jams the police report now in the ten largest
  // cities, counted as check_road_status {place} counts them.
  {
    key: "jam", sign: "autobahn", tile: "jams", tools: ["check_autobahn_traffic", "check_autobahn_traffic", "check_road_status"],
    answers: [
      // check_autobahn_traffic {roads: ["A3"]}, re-asked 2026-12-28 02:22: "A3 — Kein Stau gemeldet"; 5 closures, 58 roadworks on the whole A3. Reworded: no jam at night.
      { values: { closures: "5", works: "58", asOf: "28.12.2026, 02:22" }, names: { }, credits: ["mobilithek_ald_14d", "autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern", "mobilithek_los_nrw", "mobilithek_los_nrw_lanes", "dwd"], more: true },
      // check_autobahn_traffic {roads: ["A1", "A3", "A4"]}, re-asked 2026-12-28 02:22 and 02:28: "A1 — Kein Stau gemeldet", "A3 — Kein Stau gemeldet"; the text was cut before the A4, asked alone at 02:28: "A4 — Kein Stau gemeldet". Reworded: no jam at night.
      { values: { asOf: "28.12.2026, 02:28" }, names: { }, credits: ["autobahn", "bast_lcl", "bkg_gvisys", "dwd", "mobilithek_ald_14d", "mobilithek_los_nrw", "mobilithek_los_nrw_lanes", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern", "mobilithek_roadworks_nrw_lvz", "mobilithek_sperrinfosys_sn", "mobilithek_traffic_sh"] },
      // check_road_status {road: "A7", horizon_days: 1, limit: 11}, re-asked 2026-12-28 02:22: 3 closures, the first "A7, AS HH-Volkspark - AS HH-Othmarschen, achtstreifige Erweiterung und Neubau Altonatunnel". Reworded: the closure is back in the answer (the wording of 02.11.).
      { values: { n: "3", asOf: "28.12.2026, 02:22" }, names: { a: "HH-Volkspark", b: "HH-Othmarschen", tunnel: "Altonatunnel" }, credits: ["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"] },
    ],
  },
  {
    key: "parking", sign: "parking", tile: "lorry", extra: "carparks", live: "parking", tools: ["find_parking", "find_parking", "find_parking"],
    answers: [
      // find_parking {place: "Köln Hbf", kind: "car_park"}, re-asked 2026-12-28 02:17: "Am Dom — 0,3 km, 220 Plätze, 158 frei" and "Philharmonie — 0,3 km, 279 Plätze, 114 frei".
      { values: { f1: "158", t1: "220", f2: "114", t2: "279", asOf: "28.12.2026, 02:17" }, names: { p1: "Am Dom", p2: "Philharmonie" }, credits: ["mobilithek_park_koeln_static", "mobilithek_park_koeln_dyn", "mobilithek_park_nrw_parken", "osm", "db_stada"] },
      // find_parking {road: "A9", kind: "truck"}, re-asked 2026-12-28 02:22: the same three Autohöfe first, no occupancy published.
      { values: { asOf: "28.12.2026, 02:22" }, names: { p1: "24-TOTAL Autohof Leipzig Flughafen", p2: "Aral Autohof Bad Berneck", p3: "Aral Autohof Zorbau" }, credits: ["mobilithek_truckpark_static_geonutzv", "osm", "bast_lcl"] },
      // find_parking {place: "Essen Hbf", kind: "park_and_ride"}, re-asked 2026-12-28 02:22: "Essen West S — P+R, 2,5 km" and "Essen Frohnhausen S — P+R, 3,5 km", no occupancy published.
      { values: { k1: "2", k1d: "5", k2: "3", k2d: "5", asOf: "28.12.2026, 02:22" }, names: { p1: "Essen West S", p2: "Essen Frohnhausen S" }, credits: ["vrr_park_ride", "mobilithek_park_nrw_pr", "osm", "db_stada"] },
    ],
  },
  {
    key: "charging", sign: "charging", tile: "charging", live: "charging", tools: ["find_charging_station", "find_charging_station", "find_charging_station"],
    answers: [
      // find_charging_station {place: "Leipzig", min_power_kw: 150}, re-asked 2026-12-28 02:23: "15. Richard Lehmannstraße 117, 04104 Leipzig (Pfalzwerke AG) — 2,8 km, CCS2, bis 300 kW, keine Statusdaten, laut Ladesäulenregister". Another site: Friedrich-Ebert-Str. 51 has live data now. The answer's other sites also rest on Stadtwerke Leipzig's own feed (CC0 1.0), which this build's register does not hold yet; nothing of it is quoted.
      { values: { kw: "300", asOf: "28.12.2026, 02:23" }, names: { site: "Pfalzwerke AG", address: "Richard Lehmannstraße 117, 04104 Leipzig" }, credits: ["mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "mobilithek_afir_eround_dyn", "mobilithek_afir_eround_stat", "mobilithek_afir_lichtblick_dyn", "mobilithek_afir_lichtblick_stat", "mobilithek_afir_tesla_stat", "bnetza_lsr", "bkg_gvisys"], more: true },
      // find_charging_station {place: "Ingolstadt", min_power_kw: 150}, re-asked 2026-12-28 02:23: DE*EWE Nürnberger Straße 12 (150 kW, Status von 27.12. 23:23) and Eviny Frühlingstraße 31 (400 kW, Status von 27.12. 22:56), both "möglicherweise veraltet".
      { values: { kw1: "150", kw2: "400", asOf: "28.12.2026, 02:23" }, names: { op1: "DE*EWE", a1: "Nürnberger Straße 12, 85055 Ingolstadt", s2: "Eviny Germany Ingolstadt Frühlingstraße", a2: "Frühlingstraße 31, 85055 Ingolstadt" }, credits: ["mobilithek_afir_chargecloud_stat", "mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "mobilithek_afir_enbw_dyn", "mobilithek_afir_enbw_stat", "mobilithek_afir_eround_dyn", "mobilithek_afir_eround_stat", "mobilithek_afir_ewe_dyn", "mobilithek_afir_ewe_stat", "mobilithek_afir_vaylens_dyn", "mobilithek_afir_vaylens_stat", "bnetza_lsr", "ocpdb_chargecloud", "bkg_gvisys"] },
      // find_charging_station {place: "Hilden", min_power_kw: 150, limit: 10}, re-asked 2026-12-28 02:23: "Nordpark 2-4, 40724 Hilden (Tesla, Inc.) — bis 250 kW, … Status von 27.12. 09:00 (vor 17 h 22 min) — möglicherweise veraltet".
      { values: { kw: "250", t: "27.12., 09:00", asOf: "28.12.2026, 02:23" }, names: { brand: "Tesla", address: "Nordpark 2-4, 40724 Hilden" }, credits: ["mobilithek_afir_eclearing_dyn", "mobilithek_afir_eclearing_stat", "mobilithek_afir_ecomovement", "mobilithek_afir_ecomovement_dyn", "mobilithek_afir_ewe_dyn", "mobilithek_afir_ewe_stat", "mobilithek_afir_road_dyn", "mobilithek_afir_road_stat", "mobilithek_afir_tesla_dyn", "mobilithek_afir_tesla_stat", "bnetza_lsr", "geonames"] },
    ],
  },
  // #431: a thing by its NAME to its address, and a coordinate back to words.
  {
    key: "places", sign: "info", tile: null, tools: ["describe_location", "find_poi", "find_poi"],
    answers: [
      // describe_location {lat: 50.1109, lon: 8.6821}, re-asked 2026-12-28 02:23: "Braubachstraße 41, 60311 Frankfurt am Main (10 m)"; "Anschlussstelle: Frankfurt-Miquelallee (A66) (2,9 km)".
      { values: { m: "10", km: "2", kmd: "9", asOf: "28.12.2026, 02:23" }, names: { address: "Braubachstraße 41, 60311 Frankfurt am Main", junction: "Frankfurt-Miquelallee" }, credits: ["bast_lcl", "bkg_gvisys", "osm", "uba_umweltzonen"] },
      // find_poi {name: "Apotheke", in: "Fulda"}, re-asked 2026-12-28 02:23: the same three first, "22 Treffer"; OSM-Stand 2026-10-27.
      { values: { osm: "27.10.2026", asOf: "28.12.2026, 02:23" }, names: { p1: "Apotheke am Heertor", a1: "Rabanusstraße 1a, 36037 Fulda", p2: "Apotheke im Emaillierwerk (Dr. Wagner Apotheken)", a2: "Am Emaillierwerk 1, 36043 Fulda", p3: "Apotheke im Zitronenfalter", a3: "St.-Vinzenz-Straße 70, 36041 Fulda" }, credits: ["osm"] },
      // find_poi {name: "Elbphilharmonie", in: "Hamburg"}, re-asked 2026-12-28 02:23: "Elbphilharmonie, Platz der Deutschen Einheit 1, 20457 Hamburg"; OSM-Stand 2026-10-27.
      { values: { osm: "27.10.2026", asOf: "28.12.2026, 02:23" }, names: { poi: "Elbphilharmonie", address: "Platz der Deutschen Einheit 1, 20457 Hamburg" }, credits: ["osm"] },
    ],
  },
  // #432: what a watch can report — a closure lifted on a road, a region's late share crossing a
  // threshold, a DWD warning. The answers are the confirmations watch_situation returned on production
  // (re-asked 2026-12-28, 02:31-02:32; each watch stopped again with stop_watch right after), asked with the
  // `kind`/`key` schema: the A7 with condition {event: "reopen"}, the region by its AGS 05315 (Köln) with
  // {late_share: 0.25}, the weather by the place name "Berlin", which the server resolved to a coordinate. A watch runs three hours now. Never asked by the site's engine: a watch is a write.
  {
    key: "watch", sign: "warning", tile: null, tools: ["watch_situation", "watch_situation", "watch_situation"],
    answers: [
      // watch_situation {kind: "road", key: "A7", condition: {event: "reopen"}}, re-asked 2026-12-28 02:31 and stopped with stop_watch at once (a watch is a write): runs until 05:31, 1 of 10 used.
      { values: { road: "A7", until: "28.12., 05:31", used: "1", asOf: "28.12.2026, 02:31" }, names: { }, credits: ["viafrei_watch"] },
      // watch_situation {kind: "region", key: "05315", condition: {late_share: 0.25}}, re-asked 2026-12-28 02:31, stopped at once: runs until 05:31.
      { values: { ags: "05315", pct: "25", until: "28.12., 05:31", asOf: "28.12.2026, 02:31" }, names: { city: "Köln" }, credits: ["viafrei_watch"] },
      // watch_situation {kind: "weather", key: "Berlin"}, asked 2026-12-28 02:32, stopped at once: the weather at 52.51767,13.405538, DWD warnings from level 2, runs until 05:32. Another city: for Köln the answer opens no weather watch now (no DWD warn cell known).
      { values: { cell: "52.51767,13.405538", until: "28.12., 05:32", asOf: "28.12.2026, 02:32" }, names: { city: "Berlin" }, credits: ["viafrei_watch", "bkg_gvisys"] },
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
type FuelAskKey = "goerlitz" | "muenchen" | "leipzig" | "nuernberg";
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
