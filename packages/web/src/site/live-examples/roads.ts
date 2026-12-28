/** The recorded answers of the cards about the road itself: closures, roadworks and weather; how each was read stands in `../live-examples.ts`. */
import type { LiveExample } from "./types.js";

export const ROADS_CARDS: readonly LiveExample[] = [
  {
    key: "hhworks",
    domain: "roads",
    added: "v1.9.14",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.hhworks.q",
    // find_roadworks_ahead {place: "Steinstraße, Hamburg"}, re-asked 2026-12-28 02:18: "Steinstraße, Speersort / Straßenumbau … Vollsperrung (voraussichtlich im Frühjahr 2027) … 31.08.2026 – 01.06.2028" among 8 sites.
    credits: ["hh_bauweiser", "delfi_zhv", "geonames", "bkg_gvisys"],
    names: { street: "Steinstraße", b: "Speersort" },
    values: { from: "31.08.2026", to: "01.06.2028", asOf: "28.12.2026, 02:18" },
  },
  {
    key: "motorway",
    domain: "roads",
    added: "v1.8.9",
    tool: "check_road_status",
    sign: "autobahn",
    question: "connectPage.live.motorway.q",
    // check_road_status {road: "A6"}, re-asked 2026-12-28 02:18: the one closure first, "Ersatzneubau BW 6416707 AS Frankenthal … nach A6 (20.03.2025–01.03.2027 …)".
    credits: ["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"],
    names: { place: "Frankenthal" },
    values: { from: "20.03.2025", asOf: "28.12.2026, 02:18" },
  },
  {
    key: "citywork",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_road_status",
    sign: "warning",
    question: "connectPage.live.citywork.q",
    // check_road_status {place: "Schiffbauerdamm, Berlin"}, re-asked 2026-12-28 02:18: the first row "Vollsperrung beider Fahrbahnen … von Luisenstraße bis Schiffbauerdamm bis 22.12.2028, 00:00 · 300 m".
    credits: ["berlin_planb", "mobilithek_traffic_berlin", "mobilithek_viz_berlin", "mobilithek_nms_events", "mobilithek_traffic_lms_berlin", "berlin_verkehrsdetektion", "osm"],
    names: { city: "Schiffbauerdamm, Berlin" },
    values: { to: "22.12.2028", asOf: "28.12.2026, 02:18" },
  },
  {
    key: "landroad",
    domain: "roads",
    added: "v1.8.2",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.landroad.q",
    // find_roadworks_ahead {road: "L1025"}, re-asked 2026-12-28 02:18: one site "bei 50.865, 10.622 · 04.05.2026 – 04.05.2028".
    credits: ["mobilithek_roadworks_ald_th"],
    names: { site: "50.865, 10.622" },
    values: { from: "04.05.2026", to: "04.05.2028", asOf: "28.12.2026, 02:18" },
  },
  {
    key: "saxony",
    domain: "roads",
    added: "v1.8.2",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.saxony.q",
    // find_roadworks_ahead {road: "S172"}, asked 2026-12-28 02:28: one site "bei 51.035, 13.720 · 01.06.2026 – 31.05.2027". Another road: the S95's site ended on 22.12.
    credits: ["mobilithek_roadworks_ald_sn", "mobilithek_sperrinfosys_sn"],
    names: { site: "51.035, 13.720" },
    values: { from: "01.06.2026", to: "31.05.2027", asOf: "28.12.2026, 02:28" },
  },
  {
    key: "bwroad",
    domain: "roads",
    added: "v1.9.14",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.bwroad.q",
    // find_roadworks_ahead {road: "L1100", from: "2026-12-28", to: "2027-01-03"}, re-asked 2026-12-28 02:18: "Im Zeitraum 28.12.2026–03.01.2027 eine Baustelle: L1100 … bis 31.12.2029". Asked for this week.
    credits: ["bemas_bw", "mobilithek_roadworks_ald_th"],
    values: { count: "1", from: "28.12.2026", to: "03.01.2027", until: "31.12.2029", asOf: "28.12.2026, 02:18" },
  },
  {
    key: "roadworks",
    domain: "roads",
    added: "v1.7.6",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.roadworks.q",
    // find_roadworks_ahead {road: "L111"}, re-asked 2026-12-28 02:18: one site "bei 53.656, 9.477 · 01.09.2025, 09:02 – 01.09.2027, 09:02".
    credits: ["mobilithek_roadworks_ald_ni", "mobilithek_roadworks_nlstbv"],
    names: { site: "53.656, 9.477" },
    values: { from: "01.09.2025", to: "01.09.2027", asOf: "28.12.2026, 02:18" },
  },
  {
    key: "kiel",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_road_status",
    sign: "warning",
    question: "connectPage.live.kiel.q",
    // check_road_status {place: "Kiel"}, re-asked 2026-12-28 02:19: "Kanal- und Fahrbahnsanierung · Vollsperrung der Fahrbahn … Komplette Bauzeit vom 03.11.2026 bis 11.04.2027 geplant · 4,4 km" (the closure of 14.12. ended on 19.12.; the other full closures end on 01.01.). KIEL_CARD_EXPIRES = that end.
    credits: ["kiel_baustellen", "sh_baustellen", "bkg_gvisys"],
    names: { city: "Kiel" },
    values: { to: "11.04.2027", asOf: "28.12.2026, 02:19" },
  },
  {
    key: "tomorrow",
    domain: "roads",
    added: "v1.8.2",
    tool: "find_roadworks_ahead",
    sign: "warning",
    question: "connectPage.live.tomorrow.q",
    // find_roadworks_ahead {road: "A7", from: "2026-12-29", to: "2026-12-29"}, re-asked 2026-12-28 02:19: "Im Zeitraum 29.12.2026–29.12.2026 49 Baustellen" (first 20 shown), the first until 27.07.2029.
    credits: ["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"],
    values: { count: "49", from: "29.12.2026", to: "29.12.2026", until: "27.07.2029", asOf: "28.12.2026, 02:19" },
  },
  {
    key: "closure",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_road_status",
    sign: "autobahn",
    question: "connectPage.live.closure.q",
    // check_road_status {road: "A7", limit: 11}, re-asked 2026-12-28 02:19: the first closure "A7, AS HH-Volkspark - AS HH-Othmarschen … Altonatunnel — Zeitraum dieser Bauphase: […] Ende: 18.10.27 um 00:00 Uhr". Reworded: the answer names the phase's end again (the wording of 30.11.). CLOSURE_CARD_EXPIRES = that end.
    credits: ["autobahn", "bast_lcl", "bkg_gvisys", "mobilithek_ald_14d", "mobilithek_roadworks_akd", "mobilithek_roadworks_bast", "mobilithek_roadworks_bayern"],
    names: { a: "HH-Volkspark", b: "HH-Othmarschen" },
    values: { until: "18.10.2027", end: "00:00", asOf: "28.12.2026, 02:19" },
  },
  {
    key: "weather",
    domain: "roads",
    added: "v1.8.2",
    tool: "check_weather_warnings",
    sign: "warning",
    question: "connectPage.live.weather.q",
    name: "Oberstdorf",
    // check_weather_warnings {place: "Oberstdorf"}, re-asked 2026-12-28 02:19: DWD warnings in force, STURMBÖEN (Stufe 2 von 4, 28.12. 00:00 – 29.12. 00:00) and GLÄTTE (Stufe 1, 27.12. 22:00 – 28.12. 06:00); two more start later that day. Reworded: these warnings.
    credits: ["dwd", "dwd_road", "bkg_gvisys"],
    values: { asOf: "28.12.2026, 02:19" },
  },
];
