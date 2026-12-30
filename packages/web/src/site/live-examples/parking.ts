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
    // find_parking {place: "Hamburg Jungfernstieg"}, re-asked 2026-12-28 02:17: "Alsterhaus — Parkhaus, 0,2 km, 87 Plätze, 85 frei" under "Diese Echtzeitdaten sind ungeprüft." The answer also names two Hamburg sets this build's register does not hold yet (Bewohnerparkgebiete, Liefer- und Ladezonen); nothing of them is quoted.
    credits: ["hamburg_parkhaeuser", "hh_parkraum", "hh_reisebusparkplaetze", "osm", "delfi_zhv"],
    names: { stop: "Jungfernstieg", park: "Alsterhaus" },
    values: { free: "85", total: "87", asOf: "28.12.2026, 02:17" },
  },
  {
    key: "muenster",
    domain: "parking",
    added: "v1.8.12",
    tool: "find_parking",
    sign: "parking",
    question: "connectPage.live.muenster.q",
    name: "Parkhaus Stubengasse",
    // find_parking {place: "Stubengasse, Münster", kind: "car_park"}, re-asked 2026-12-28 02:17: "Parkhaus Stubengasse — 300 Plätze, 237 frei"; 18 more rows, 11 with their occupancy and 7 reported closed (more = the 11).
    credits: ["muenster_pls", "osm", "bkg_gvisys", "delfi_zhv"],
    values: { free: "237", total: "300", more: "11", asOf: "28.12.2026, 02:17" },
  },
  {
    key: "carpark",
    domain: "parking",
    added: "v1.8.1",
    tool: "find_parking",
    sign: "parking",
    question: "connectPage.live.carpark.q",
    name: "An Farina",
    // find_parking {place: "Köln Hbf", kind: "car_park"}, re-asked 2026-12-28 02:17: "An Farina — Parkhaus, 160 Plätze, 142 frei"; of the 19 other rows 12 with their occupancy and 7 reported closed (more = the 12). Another car park: Altstadt-Nord/Hbf reads "200 frei" in every answer since 30.11., by day and by night.
    credits: ["osm", "mobilithek_park_koeln_dyn", "mobilithek_park_koeln_static", "mobilithek_park_nrw_parken", "db_stada"],
    values: { free: "142", total: "160", more: "12", asOf: "28.12.2026, 02:17" },
  },
  {
    key: "truckstop",
    domain: "parking",
    added: "v1.8.2",
    tool: "find_parking",
    sign: "lorry",
    question: "connectPage.live.truckstop.q",
    name: "BREAK Autohof Hamburg-Nordheide",
    // find_parking {lat: 53.162, lon: 10.062, kind: "truck"}, re-asked 2026-12-28 02:17: "BREAK Autohof Hamburg-Nordheide — Lkw-Parkplatz, 28 m, 87 frei".
    credits: ["osm", "mobilithek_park_bosch_dyn", "mobilithek_park_bosch_static", "mobilithek_truckpark_static_geonutzv"],
    values: { free: "87", asOf: "28.12.2026, 02:17" },
  },
  {
    key: "lorry",
    domain: "parking",
    added: "v1.7.6",
    tool: "find_parking",
    sign: "lorry",
    question: "connectPage.live.lorry.q",
    name: "Trucklounge Ecopark",
    // find_parking {place: "Emstek", limit: 3}, re-asked 2026-12-28 02:18: "2. Trucklounge Ecopark — Lkw-Parkplatz, 3,0 km, 42 frei".
    credits: ["osm", "mobilithek_park_trucklounge_occ", "mobilithek_park_trucklounge", "mobilithek_truckpark_static_geonutzv", "bkg_gvisys"],
    // the site's name and its free spaces are the operator's own; the rest located the town and listed the sites beside it
    shown: ["mobilithek_park_trucklounge_occ", "mobilithek_park_trucklounge"],
    values: { free: "42", asOf: "28.12.2026, 02:18" },
  },
  {
    key: "parkride",
    domain: "parking",
    added: "v1.8.2",
    tool: "find_parking",
    sign: "parking",
    question: "connectPage.live.parkride.q",
    // find_parking {place: "Dortmund", kind: "park_and_ride", limit: 3}, re-asked 2026-12-28 02:18: "Dortmund Hbf — P+R, 0,9 km" and "Dortmund Hafen — P+R, 1,7 km", no occupancy published.
    credits: ["osm", "mobilithek_park_nrw_pr", "vrr_park_ride", "bkg_gvisys"],
    names: { p1: "Dortmund Hbf", p2: "Dortmund Hafen" },
    values: { km1: "0", kmd1: "9", km2: "1", kmd2: "7", asOf: "28.12.2026, 02:18" },
  },
];
