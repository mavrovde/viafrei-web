/** The integrations shipped with the 2.2 releases, without their words. */
import type { NewsFacts } from "../types.js";

export const NEWS_2_2: readonly NewsFacts[] = [
  {
    // 2.2.9 integration, approved by the owner 2026-10-19 ("I approve news"), live with 2.2.10 after the prod check.
    id: "lkw-beschraenkungen-koeln",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.9",
    issue: 843,
    credits: ["lorry_koeln_beschraenkungen"],
    tool: "check_road_status",
  },
  {
    // 2.2.9 integration, approved by the owner 2026-10-19 ("I approve news"), live with 2.2.10 after the prod check.
    id: "parken-kiel",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.9",
    issue: 608,
    credits: ["kiel_parkplaetze", "kiel_park_ride"],
    tool: "find_parking",
  },
  {
    // 2.2.9 integration, approved by the owner 2026-10-19 ("I approve news"), live with 2.2.10 after the prod check.
    id: "behindertenparkplaetze-frankfurt",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.9",
    issue: 614,
    credits: ["frankfurt_behindertenparkplaetze"],
    tool: "find_parking",
  },
  {
    // 2.2.9 (#615): drafted by ingest-dev, approved by the owner 2026-10-19 ("sure"), live after the prod check.
    // Dated as the 2.2.9 block, which the cut re-dates. The text holds the answer's rule: the city's
    // network, its classes and streets, its date, and that it is no all-clear.
    id: "lkw-netz-koeln",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.9",
    issue: 615,
    credits: ["lorry_koeln_verbindungen"],
    tool: "check_road_status",
  },
  {
    // 2.2.6 (#568, #572): drafted by ingest-dev, approved by the owner 2026-10-19. The text holds the read rule:
    // measured, not reported; dicht is never a jam; Hamburg lists only what is not flowing, so no free count.
    id: "verkehrslage-hamburg-bonn",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.6",
    issue: 568,
    credits: ["hh_verkehrslage", "bonn_verkehrslage"],
    tool: "check_road_status",
  },
  {
    // 2.2.6 (#574, #575): drafted by ingest-dev, approved by the owner 2026-10-19.
    id: "muenchen-baustellen-umweltzone",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.6",
    issue: 574,
    credits: ["muenchen_baustellen", "muenchen_umweltzone"],
    tool: "find_roadworks_ahead",
  },
  {
    // 2.2.6 (#638): drafted by ingest-dev, approved by the owner 2026-10-19.
    id: "lang-lkw-positivnetz",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.6",
    issue: 638,
    credits: ["lorry_bast_langlkw", "lorry_hh_langlkw"],
    tool: "check_road_status",
  },
  {
    // 2.2.6 (#641): drafted by ingest-dev, approved by the owner 2026-10-19. The text holds the ruling's conditions:
    // the values as published, the signs on site binding, not for route guidance.
    id: "durchfahrtshoehen-bremen",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.6",
    issue: 641,
    credits: ["lorry_hb_durchfahrtshoehen", "lorry_hb_fuehrungshoehen"],
    tool: "check_road_status",
  },
  {
    // 2.2.6 (#639, #640): drafted by ingest-dev, approved by the owner 2026-10-19.
    id: "lkw-beschraenkungen-nrw-rheinmain",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.6",
    issue: 639,
    credits: ["lorry_sevas_nrw", "lorry_ivm_vorrangnetz", "lorry_ivm_beschilderung"],
    tool: "check_road_status",
  },
  {
    // 2.2.5 (#586, #612): drafted by ingest-dev, approved by the owner 2026-10-19.
    id: "barrierefreie-haltestellen-dresden-muenster",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.5",
    issue: 586,
    credits: ["dresden_bf_haltestellen", "muenster_bf_haltestellen"],
    tool: "check_station_facilities",
  },
  {
    // 2.2.5 (#636): drafted by ingest-dev, approved by the owner 2026-10-19 (the data-steward ruling on the register row is still pending).
    id: "barrierefreiheit-aus-openstreetmap",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.5",
    issue: 636,
    credits: ["tuc_vdv462"],
    tool: "check_station_facilities",
  },
  {
    // 2.2.5 (#634): drafted by ingest-dev, approved by the owner 2026-10-19.
    id: "auslastung-mvv-regionalbus",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.5",
    issue: 634,
    credits: ["mvv_bus_load"],
    tool: "get_departures",
  },
  {
    // 2.2.5 (#571): drafted by ingest-dev, approved by the owner 2026-10-19.
    id: "ladestatus-hamburg",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.5",
    issue: 571,
    credits: ["hh_emobility"],
    tool: "find_charging_station",
  },
  {
    // 2.2.5 (#635): drafted by access-point-dev, approved by the owner 2026-10-19.
    id: "barrierefreiheit-baden-wuerttemberg",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.5",
    issue: 635,
    credits: ["bfrk_spnv", "bfrk_oepnv"],
    tool: "check_station_facilities",
  },
  {
    // 2.2.5 (#632): drafted by access-point-dev, approved by the owner 2026-10-19.
    id: "vrn-echtzeit-rhein-neckar",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.5",
    issue: 632,
    credits: ["vrn_rt"],
    tool: "check_transit_disruption",
  },
  {
    // 2.2.5 (#631): drafted by access-point-dev, approved by the owner 2026-10-19.
    id: "vbn-echtzeit-niedersachsen-bremen",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.5",
    issue: 631,
    credits: ["vbn_siri_et"],
    tool: "check_transit_disruption",
  },
  {
    // 2.2.4 (#573 and the portals): drafted by ingest-dev, approved by the lead 2026-10-18.
    id: "baustellen-staedte-laender",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.4",
    issue: 573,
    credits: ["kiel_baustellen", "sh_baustellen", "bb_baustellen", "freiburg_baustellen", "stuttgart_baustellen", "karlsruhe_tba", "frankfurt_verkehr", "berlin_planb", "duisburg_baustellen", "aachen_baustellen", "ingolstadt_baustellen", "koeln_baustellen", "muenster_baustellen", "dortmund_baustellen"],
    tool: "find_roadworks_ahead",
  },
  {
    // 2.2.4 (#575, #637): drafted by ingest-dev, approved by the lead 2026-10-18.
    id: "umweltzone-am-punkt",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.4",
    issue: 575,
    credits: ["berlin_umweltzone", "aachen_umweltzone", "duisburg_umweltzone", "uba_umweltzonen"],
    tool: "get_driving_rules",
  },
  {
    // 2.2.4 (#580): drafted by ingest-dev, approved by the lead 2026-10-18.
    id: "dortmund-sensoren-behindertenparkplaetze-ladeplaetze",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.4",
    issue: 580,
    credits: ["dortmund_parksensoren"],
    tool: "find_parking",
  },
  {
    // 2.2.3 (#604, #606, #691, #598): drafted by ingest-dev, approved by the lead 2026-10-18.
    id: "zweite-quelle-berlin-sachsen-autobahn",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.3",
    issue: 604,
    credits: ["mobilithek_viz_berlin", "mobilithek_traffic_lms_berlin", "mobilithek_sperrinfosys_sn", "mobilithek_ald_14d"],
    tool: "check_road_status",
  },
  {
    // 2.2.3 (#595, #596, #597): drafted by ingest-dev, approved by the lead 2026-10-18.
    id: "baustellen-bayern-mv-umleitungen-nrw",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.3",
    issue: 595,
    credits: ["mobilithek_roadworks_bayern", "mobilithek_roadworks_mv", "mobilithek_detours_nrw"],
    tool: "find_roadworks_ahead",
  },
  {
    // 2.2.3 (#602): drafted by ingest-dev, approved by the lead 2026-10-18.
    id: "verkehrslage-autobahn-nrw",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.3",
    issue: 602,
    credits: ["mobilithek_los_nrw"],
    tool: "check_autobahn_traffic",
  },
  {
    // 2.2.2 (#769, #770): approved by the lead 2026-10-18.
    id: "parken-wuppertal-leipzig-pr",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.2",
    issue: 769,
    credits: ["mobilithek_park_wuppertal_static", "mobilithek_park_leipzig_pr_static", "mobilithek_park_leipzig_pr_dyn"],
    tool: "find_parking",
  },
  {
    // 2.2.2 (#613, #626, #627, #629, #630): approved by the lead 2026-10-18.
    id: "parken-freiburg-herrenberg-jena-vrr-karlsruhe",
    kind: "new",
    date: "2026-10-18",
    release: "2.2.2",
    issue: 613,
    credits: ["freiburg_parkleitsystem", "freiburg_park_ride", "herrenberg_parkapi", "jena_parkdaten", "vrr_park_ride", "trk_lkw_parken"],
    tool: "find_parking",
  },
];
