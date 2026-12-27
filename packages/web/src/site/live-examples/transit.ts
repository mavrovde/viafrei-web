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
];
