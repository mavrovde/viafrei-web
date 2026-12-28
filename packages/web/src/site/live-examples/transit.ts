/** The recorded answers of the cards about bus, train and station; how each was read stands in `../live-examples.ts`. */
import type { LiveExample } from "./types.js";

export const TRANSIT_CARDS: readonly LiveExample[] = [
  {
    key: "stadtbahn",
    domain: "transit",
    added: "v1.8.16",
    tool: "check_station_facilities",
    sign: "info",
    question: "connectPage.live.stadtbahn.q",
    // check_station_facilities {station: "Frankfurt (Main) Hbf", facility: "escalator"}, re-asked 2026-12-28 02:19: 6 of 39 escalators with a known status out of service (3 unknown, 42 reported), among them 4 im Umbau. Reworded: none is in Wartung now. The key stays `stadtbahn` (the ledger keeps it); a station of the Bahn's own FaSta data, as the data steward allows.
    credits: ["db_fasta", "delfi_static"],
    names: { station: "Frankfurt (Main) Hbf" },
    values: { out: "6", total: "42", rebuild: "4", asOf: "28.12.2026, 02:19" },
  },
  {
    key: "bikes",
    domain: "transit",
    added: "v1.8.16",
    tool: "find_sharing",
    sign: "info",
    question: "connectPage.live.bikes.q",
    // find_sharing {place: "Kiel Hbf"}, re-asked 2026-12-28 02:19: eight stations within 1 km; "Hauptbahnhof (Donkey Republic Kiel) — 22 Räder frei · 0,1 km". Kiel and not Köln on purpose (data steward, #486).
    credits: ["gbfs_donkey", "db_stada"],
    names: { station: "Kiel Hbf", dock: "Hauptbahnhof", operator: "Donkey Republic" },
    values: { free: "22", docks: "8", radius: "1", asOf: "28.12.2026, 02:19" },
  },
  {
    key: "lift",
    domain: "transit",
    added: "v1.8.1",
    tool: "check_station_facilities",
    sign: "info",
    question: "connectPage.live.lift.q",
    // check_station_facilities {station: "Köln Hbf", facility: "elevator"}, re-asked 2026-12-28 02:19: 7 of 7 with a known status in service, 1 with no status ("Aufzug zu Gleis 8/9 … wird nicht überwacht"); 8 lifts.
    credits: ["db_fasta", "delfi_static", "mobilithek_openstation_netex", "mobilithek_openstation_siri_fm"],
    names: { station: "Köln Hbf" },
    values: { total: "8", working: "7", platforms: "8/9", asOf: "28.12.2026, 02:19" },
  },
  {
    key: "alert",
    domain: "transit",
    added: "v1.8.1",
    tool: "check_transit_disruption",
    sign: "stop",
    question: "connectPage.live.alert.q",
    // check_transit_disruption {region: "Niedersachsen"}, re-asked 2026-12-28 02:28: 82 alerts in force; 0 % of the trips late (0 of 30 in the last 30 minutes, at night; two asks before had too few trips for a share).
    credits: ["delfi_rt_sa", "delfi_siri_sx", "delfi_rt_tu"],
    values: { count: "82", share: "0", late: "0", trips: "30", asOf: "28.12.2026, 02:28" },
  },
  {
    key: "platform",
    domain: "transit",
    added: "v1.8.2",
    tool: "get_train_departures",
    sign: "train",
    question: "connectPage.live.platform.q",
    // get_train_departures {station: "Köln Hbf", duration_min: 60}, asked 2026-12-28 02:21: "02:09 ICE 920 → Hamburg-Altona, Gleis 4, +19 min (ca. 02:28)". Another station: Berlin Hbf had three departures, all on time.
    credits: ["db_stada", "delfi_static", "db_timetables"],
    names: { station: "Köln Hbf", train: "ICE 920", dest: "Hamburg-Altona" },
    values: { planned: "02:09", expected: "02:28", delay: "19", platform: "4", asOf: "28.12.2026, 02:21" },
  },
  {
    key: "train",
    domain: "transit",
    added: "v1.8.1",
    tool: "get_train_departures",
    sign: "stop",
    question: "connectPage.live.train.q",
    // get_train_departures {station: "Frankfurt (Main) Hbf", categories: ["RE", "RB"], duration_min: 120}, re-asked 2026-12-28 02:30: "04:06 RB68 → Heidelberg Hbf, Gleis 12, pünktlich" and "04:29 RE70 → Mannheim Hbf", on time too. Reworded: on time (the wording of 02.11.).
    credits: ["db_stada", "delfi_static", "db_timetables", "delfi_rt_tu"],
    names: { station: "Frankfurt (Main) Hbf", dest: "Heidelberg Hbf" },
    values: { line: "RB68", planned: "04:06", platform: "12", n: "2", all: "2", last: "04:29", asOf: "28.12.2026, 02:30" },
  },
  {
    key: "region",
    domain: "transit",
    added: "v1.8.2",
    tool: "check_transit_disruption",
    sign: "stop",
    question: "connectPage.live.region.q",
    // check_transit_disruption {region: "Nordrhein-Westfalen"}, re-asked 2026-12-28 02:20: 10 % late (9 of 94 trips in the last 30 minutes, at night); 58 trips skip at least one stop.
    credits: ["delfi_rt_tu"],
    values: { share: "10", late: "9", trips: "94", skipped: "58", asOf: "28.12.2026, 02:20" },
  },
];
