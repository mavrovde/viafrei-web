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
    // find_roadworks_ahead {place: "Steinstraße, Hamburg"}, re-asked 2026-12-14 11:30 (the first ask answered "die API antwortet gerade nicht"): "Steinstraße, Speersort / Straßenumbau … 31.08.2026 – 01.06.2028" among 7 sites. Stand 11:26.
    credits: ["hh_bauweiser", "delfi_zhv", "geonames", "bkg_gvisys"],
    names: { street: "Steinstraße", b: "Speersort" },
    values: { from: "31.08.2026", to: "01.06.2028", asOf: "14.12.2026, 11:26" },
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
];
