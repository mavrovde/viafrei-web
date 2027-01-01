/**
 * What came between the middle of November and the end of December 2026, told by subject and not by source, without its
 * words. The sources of these weeks are read by configuration and the site has releases of its own, so no entry names a
 * release (`release: null`): the page prints the day a visitor could see it. An entry names as `credits` the sources its
 * text and its question speak of; an id that the image's copy does not hold is the API's own, credited once its list is
 * read (`site/source-list.ts`; `test/fixtures/news-credits.json` holds the lines as listed on 2026-12-31).
 */
import type { NewsFacts } from "../types.js";

/** All of them were asked for in one issue of this repository. */
const ISSUE = 358;
const entry = (id: string, date: string, tool: string, credits: readonly string[], { kind = "new", names = [] }: Partial<Pick<NewsFacts, "kind" | "names">> = {}): NewsFacts => ({ id, kind, date, release: null, issue: ISSUE, credits, tool, names });

export const NEWS_DECEMBER_2026: readonly NewsFacts[] = [
  entry("parkhaeuser-zeiten-gebuehren", "2026-12-31", "find_parking", ["freiburg_parkleitsystem", "parkapi_bw_freiburg", "parkapi_bw_pbw"], { names: ["Zentrum Oberwiehre"] }),
  // the register's rule for fuel: the news names no price and no order of filling stations, and does not credit their source
  entry("tanken-laden-orte", "2026-12-31", "find_charging_station", ["bnetza_lsr", "mobilithek_afir_ecomovement", "afir_stadtwerke_leipzig_dyn"]),
  entry("parkplaetze-wer-darf", "2026-12-30", "find_parking", ["osm", "muenster_pls"]),
  entry("ueber-viafrei-22-sprachen", "2026-12-30", "check_autobahn_traffic", ["autobahn"]),
  entry("haltestellen-adressen", "2026-12-28", "get_departures", ["delfi_static", "delfi_siri_et", "delfi_rt_tu", "vrn_rt"], { names: ["Mannheim Hauptbahnhof"] }),
  entry("fahrrad-abstellen-reparieren-teilen", "2026-12-25", "find_parking", [
    "karlsruhe-fahrradabstellanlagen",
    "rostock-fahrradparken",
    "bw-fahrradparken-haltestellen",
    "augsburg-servicepunkte-fahrrad",
    "freiburg-reparaturstationen",
    "hh-switch-punkte",
    "gbfs_nextbike",
    "gbfs_donkey",
  ], { names: ["nextbike", "Donkey Republic", "Marktplatz"] }),
  entry("behindertenparkplaetze-sechs-staedte", "2026-12-25", "find_parking", [
    "bielefeld-behindertenparkplaetze",
    "freiburg-behindertenparkplaetze",
    "hh-behindertenstellplaetze",
    "koeln-behindertenparkplaetze",
    "neuss-behindertenparkplaetze",
    "ulm-behindertenparkplaetze",
    "karlsruhe-wohnmobilparkplaetze",
    "rothenburg-wohnmobilstellplaetze",
  ], { names: ["Rothenburg ob der Tauber", "Rothenburg ob der Tauberben", "ob der Tauber"] }), // Hungarian declines its end, others the town alone
  entry("lkw-verbote-hoehen-gewichte", "2026-12-25", "check_road_status", ["lorry_dresden_verbotszonen", "lorry_dresden_vorrangrouten", "lorry_sevas_nrw", "lorry_hb_durchfahrtshoehen"]),
  entry("baustellen-bochum-norderstedt-rostock-wesel", "2026-12-23", "check_road_status", ["bochum-baustellen", "norderstedt-baustellen", "rostock-baustellen", "wesel-baustellen"]),
  entry("ladepunkte-weitere-betreiber", "2026-12-22", "find_charging_station", ["afir_stadtwerke_leipzig_dyn", "afir_virta_dyn", "afir_evry_dyn", "afir_ladegmbh_dyn", "afir_pump_dyn"], { names: ["Stadtwerke Leipzig", "Virta", "EVRY", "LADE", "PUMP"] }),
  // what works better is no source's: nothing is credited
  entry("seiten-seltener-ueberlastet", "2026-12-31", "check_autobahn_traffic", [], { kind: "better" }),
  entry("fehlendes-wird-gesagt", "2026-12-31", "check_road_status", [], { kind: "better" }),
];
