/** The recorded answers of the cards about a place to park; how each was read stands in `../live-examples.ts`. */
import type { LiveExample } from "./types.js";

export const PARKING_CARDS: readonly LiveExample[] = [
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
];
