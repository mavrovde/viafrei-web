/**
 * The "New on ViaFrei" and "Plans" entries of the News page (#588).
 *
 * Every entry is APPROVED text: `scripts/news-draft.ts` drafts one from the
 * release's CHANGELOG block when a credits id ships without an entry, and a
 * person writes the wording in `news/i18n/`. `test/news.test.ts` fails while a credits id
 * of `catalogue.credits` is neither named by an entry nor in
 * `CREDITS_BEFORE_NEWS`, so an integration cannot ship silently.
 *
 * One language per page (#449): an entry is shown in exactly the languages it
 * has text for; a missing translation leaves it out of that page and never
 * falls back to German. The credit lines are not here: they are rendered from
 * the register (`catalogue.credits`, German and verbatim) by `credits` id.
 *
 * The ask question is a real question the named tool answers from the named
 * source; the date is the day the release that shipped it was cut.
 *
 * Plans (`kind: "plan"`): an open issue the OWNER has labelled `planned` on
 * GitHub (the label exists since 2026-10-12; only the owner applies it). A plan
 * says "planned" and promises no date: `release` is null, it carries NO credit
 * lines (nothing of the source is served yet, so nothing is attributed), and
 * its `ask` is a real question the named tool will answer once it ships; `date`
 * is the day the plan was listed. When its issue ships, the entry is removed or
 * becomes a "new" entry with its release, date and credits; when the label is
 * taken off, it is removed. `scripts/news-plans.ts` (run by the lead at a
 * release; it calls `gh`, so never in a test) lists the `planned` issues with
 * no entry here and every plan entry whose issue is closed or unlabelled.
 */
import type { Lang } from "../site/pages.js";
import { draftTextsFor, newsTextsFor } from "./i18n/index.js";

export const NEWS_KINDS = ["new", "plan"] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

export type NewsText = {
  readonly title: string;
  readonly body: string;
  /** The ready-made question for an assistant connected to ViaFrei. */
  readonly ask: string;
};

/** What an entry is, without its words. */
type NewsFacts = {
  /** The permalink anchor: lower-case, digits and hyphens. */
  readonly id: string;
  readonly kind: NewsKind;
  /** `YYYY-MM-DD`: a "new" entry's release date; a plan's listing day. */
  readonly date: string;
  /** The release that shipped it; null for a plan, which promises none. */
  readonly release: string | null;
  readonly issue: number;
  /** Register ids from `catalogue.credits`, rendered as the entry's source lines. Empty for a plan. */
  readonly credits: readonly string[];
  /** The tool that answers `ask`. */
  readonly tool: string;
};

export type NewsEntry = NewsFacts & { readonly text: Partial<Record<Lang, NewsText>> };

// 2.1 (#646–#670): the AFIR operators read from their own Mobilithek publications.
const AFIR_OPERATORS_2_1 = [
  "mobilithek_afir_pump_stat",
  "mobilithek_afir_edri_stat",
  "mobilithek_afir_edri_dyn",
  "mobilithek_afir_audi_stat",
  "mobilithek_afir_audi_dyn",
  "mobilithek_afir_enerando_dyn",
  "mobilithek_afir_enio_stat",
  "mobilithek_afir_enio_dyn",
  "mobilithek_afir_evprice_stat",
  "mobilithek_afir_evprice_dyn",
  "mobilithek_afir_ewe_stat",
  "mobilithek_afir_ewe_dyn",
  "mobilithek_afir_gls_stat",
  "mobilithek_afir_gls_dyn",
  "mobilithek_afir_gpjoule_stat",
  "mobilithek_afir_gpjoule_dyn",
  "mobilithek_afir_gridco_stat",
  "mobilithek_afir_gridco_dyn",
  "mobilithek_afir_eround_stat",
  "mobilithek_afir_eround_dyn",
  "mobilithek_afir_inergia_stat",
  "mobilithek_afir_inergia_dyn",
  "mobilithek_afir_rudnick_stat",
  "mobilithek_afir_lichtblick_stat",
  "mobilithek_afir_lichtblick_dyn",
  "mobilithek_afir_monta_stat",
  "mobilithek_afir_monta_dyn",
  "mobilithek_afir_qwello_stat",
  "mobilithek_afir_qwello_dyn",
  "mobilithek_afir_road_stat",
  "mobilithek_afir_road_dyn",
  "mobilithek_afir_smatrics_stat",
  "mobilithek_afir_smatrics_dyn",
  "mobilithek_afir_wirelane_stat",
  "mobilithek_afir_wirelane_dyn",
  "mobilithek_afir_chargecloud_stat",
  "mobilithek_afir_chargecloud_dyn",
  "mobilithek_afir_vaylens_stat",
  "mobilithek_afir_vaylens_dyn",
  "mobilithek_afir_ladenetz_stat",
  "mobilithek_afir_ladenetz_dyn",
  "mobilithek_afir_ladebusiness_stat",
  "mobilithek_afir_ladebusiness_dyn",
] as const;

const PARKAPI_BW = [
  "parkapi_bw_karlsruhe", "parkapi_bw_freiburg", "parkapi_bw_vrs", "parkapi_bw_mannheim", "parkapi_bw_stuttgart", "parkapi_bw_heidelberg", "parkapi_bw_konstanz",
  "parkapi_bw_buchen", "parkapi_bw_aalen", "parkapi_bw_ulm", "parkapi_bw_friedrichshafen", "parkapi_bw_herrenberg", "parkapi_bw_vrn", "parkapi_bw_pbw", "parkapi_bw_p_m_bw",
] as const;

const PUBLISHED: readonly NewsFacts[] = [
  {
    // 2.6.18 (#1304): the speed-enforcement locations on the motorway pages and their exit pages, not only on the place
    // card. Drafted at 2.6.18 under the owner's standing "Yes to any news" (2026-10-24); the cut re-dates it.
    id: "blitzer-autobahnseiten",
    kind: "new",
    date: "2026-11-16",
    release: "2.6.18",
    issue: 1304,
    credits: ["mobilithek_speed_karlsruhe", "osm_speed_cameras"],
    tool: "find_speed_cameras",
  },
  {
    // 2.6.16 (the ingestor's #3, #1293): FlixBus and FlixTrain beside the DELFI board in get_departures and on
    // the stations card. Drafted at the 2.6.16 cut under the owner's standing "Yes to any news" (2026-10-24).
    id: "flixbus-flixtrain-abfahrten",
    kind: "new",
    date: "2026-11-13",
    release: "2.6.16",
    issue: 1293,
    credits: ["flix_transit"],
    tool: "get_departures",
  },
  {
    // 2.6 (#1012, #1013, #1015): the speed-enforcement publications of Konstanz, Bottrop and Essen, added to
    // find_speed_cameras and the speed card in the 2.6 line (not 2.5.4's). Drafted by ingest-dev 2026-11-12 under the
    // owner's standing "Yes to any news" (2026-10-24); the cut sets the release and re-dates it to the release day.
    id: "blitzer-bottrop-essen-konstanz",
    kind: "new",
    date: "2026-11-13",
    release: "2.6.14",
    issue: 1015,
    credits: ["essen_geschwindigkeit", "mobilithek_speed_bottrop", "mobilithek_speed_konstanz"],
    tool: "find_speed_cameras",
  },
  {
    // 2.5 (#1075): the VBB's station entrances and lifts, answered by check_station_facilities and the stations card.
    // Approved under the owner's standing "Yes to any news" (2026-10-24); the cut re-dates it to the release day.
    id: "aufzuege-u-bahnhoefe-berlin-brandenburg",
    kind: "new",
    date: "2026-11-09",
    release: "2.5.23",
    issue: 1075,
    credits: ["vbb_haltestellenzugaenge"],
    tool: "check_station_facilities",
  },
  {
    // 2.5.14 (#1043): a tram level with an underground OpenStreetMap station within 300 m is a station page, credited
    // to the ODbL match (`osm_underground_stations`), which no MCP tool answers from, so the ask is the departures
    // tool's, as for the maps' streets (#1099). Approved under the owner's standing "Yes to any news" (2026-10-24);
    // dated by the Linux round of 2.5.14, the cut re-dates it to the release day.
    id: "stadtbahn-stationen-unter-der-erde",
    kind: "new",
    date: "2026-11-05",
    release: "2.5.14",
    issue: 1043,
    credits: ["osm_underground_stations"],
    tool: "get_departures",
  },
  {
    // 2.5.4 (#1040): drafted by ingest-dev 2026-11-01, approved under the owner's standing "Yes to any news"
    // (2026-10-24) and dated at the 2.5.4 cut. The text holds the read rule: published locations for planning,
    // the notice on every answer, never a warning while driving.
    id: "blitzer-standorte-planung",
    kind: "new",
    date: "2026-11-02",
    release: "2.5.4",
    issue: 1040,
    credits: ["mobilithek_speed_aachen", "mobilithek_speed_duesseldorf", "mobilithek_speed_karlsruhe", "mobilithek_speed_koeln"],
    tool: "find_speed_cameras",
  },
  {
    // 2.5.4 (#603): SWT Trier's car parks and parking lots with their live free spaces, the first parking source for
    // Trier. Drafted under the owner's standing "Yes to any news" (2026-10-24).
    id: "parken-trier",
    kind: "new",
    date: "2026-11-02",
    release: "2.5.4",
    issue: 603,
    credits: ["mobilithek_park_trier_static", "mobilithek_park_trier_dyn"],
    tool: "find_parking",
  },
  {
    // 2.4.2 (#617): Stadt Konstanz's car parks with their live free spaces, the first live count for Konstanz (the
    // ParkAPI bundle's copy carried none); a lot both publish is one entry crediting both. Approved under the owner's standing "Yes to any news" (2026-10-24).
    id: "parken-konstanz",
    kind: "new",
    date: "2026-10-26",
    release: "2.4.2",
    issue: 617,
    credits: ["mobilithek_park_konstanz_static", "mobilithek_park_konstanz_dyn"],
    tool: "find_parking",
  },
  {
    // 2.4.2 (#616): the Landeshauptstadt Wiesbaden's car parks and their live percentage (W-2/W-3: the publisher's
    // percentage only, no derived free count). Approved under the owner's standing "Yes to any news" (2026-10-24).
    id: "parken-wiesbaden",
    kind: "new",
    date: "2026-10-26",
    release: "2.4.2",
    issue: 616,
    credits: ["mobilithek_park_wiesbaden_static", "mobilithek_park_wiesbaden_dyn"],
    tool: "find_parking",
  },
  {
    // 2.3.23 (#1020): the summary of the 2.3 line — the motorway pages and their panels, the new Mobilithek sources, the
    // charging operators, the strategic rerouting (named only as "when it publishes one"), the clock-change fix and the
    // connection. No figure: every count the site states is read at build time (`site/facts.ts`). Approved under the
    // owner's standing "Yes to any news" (2026-10-24). The credit lines are the 2.3 roadworks and traffic sources.
    id: "viafrei-2-3",
    kind: "new",
    date: "2026-10-25",
    release: "2.3.23",
    issue: 1020,
    // The cut (2.3.23): the "more charging operators" of the text are the four of #665, #845, #846 and #1021.
    // `mobilithek_routing_bab` (#690) is NOT credited here: its feed is empty and production holds no row of it,
    // so it waits in NEWS_DRAFTS (`strategisches-routing-autobahn`) — published ≠ live.
    credits: [
      "mobilithek_roadworks_akd",
      "mobilithek_roadworks_nrw_lvz",
      "mobilithek_traffic_nrw",
      "mobilithek_traffic_hamburg",
      "mobilithek_afir_tcbackend_stat",
      "mobilithek_afir_tcbackend_dyn",
      "mobilithek_afir_elu_stat",
      "mobilithek_afir_elu_dyn",
      "mobilithek_afir_chargepool",
      "mobilithek_afir_eliso_stat",
      "mobilithek_afir_eliso_dyn",
    ],
    tool: "check_autobahn_traffic",
  },
  {
    // 2.3.21 (#836, #837): drafted by access-point-dev, approved by the owner 2026-10-24 ("Yes to any news"), live with 2.3.21.
    id: "kurzzeitbaustellen-hessen",
    kind: "new",
    date: "2026-10-24",
    release: "2.3.21",
    issue: 836,
    credits: ["mobilithek_roadworks_akd", "mobilithek_roadworks_he", "mobilithek_roadworks_he_gesammelt"],
    tool: "find_roadworks_ahead",
  },
  {
    // 2.3.21 (#902): drafted by access-point-dev, approved by the owner 2026-10-24 ("Yes"), live with 2.3.21.
    id: "nrw-baustellen-landesstrassen",
    kind: "new",
    date: "2026-10-24",
    release: "2.3.21",
    issue: 902,
    credits: ["mobilithek_roadworks_nrw_lvz"],
    tool: "check_road_status",
  },
  {
    // 2.3.21 (#941): drafted by access-point-dev, approved by the owner 2026-10-24 ("Yes"), live with 2.3.21.
    id: "ausfallsicherheit-verkehrsmeldungen",
    kind: "new",
    date: "2026-10-24",
    release: "2.3.21",
    issue: 941,
    // 2.5.2 (#1121): VIZ.NRW's Einzeldatensätze are the NMS failover twin of the same messages — this entry's subject.
    credits: ["mobilithek_traffic_nrw", "mobilithek_traffic_hamburg", "mobilithek_roadworks_mv_planned", "mobilithek_los_nrw_lanes", "mobilithek_traffic_nrw_einzel"],
    tool: "check_road_status",
  },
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
  {
    id: "live-antworten-auf-der-seite",
    kind: "new",
    date: "2026-10-15",
    release: "2.1.18",
    issue: 745,
    credits: ["dwd_road"],
    tool: "check_road_status",
  },
  {
    id: "autobahn-seiten",
    kind: "new",
    date: "2026-10-14",
    release: "2.1.13",
    issue: 715,
    credits: ["bast_lcl", "mobilithek_bab_messages"],
    tool: "check_autobahn_traffic",
  },
  {
    id: "wasserstoff-bruecken-bahnhoefe",
    kind: "new",
    date: "2026-10-13",
    release: "2.1.3",
    issue: 645,
    credits: ["mobilithek_h2_stations", "mobilithek_bridges_sh", "mobilithek_park_kassel_static", "mobilithek_park_kassel_dyn"],
    tool: "find_hydrogen_station",
  },
  {
    id: "baustellen-bremen-kassel-leipzig",
    kind: "new",
    date: "2026-10-13",
    release: "2.1.2",
    issue: 594,
    credits: ["mobilithek_roadworks_bremen", "mobilithek_traffic_kassel", "mobilithek_traffic_leipzig", "mobilithek_traffic_ruesselsheim", "mobilithek_roadworks_nlstbv"],
    tool: "check_road_status",
  },
  {
    id: "ladepunkte-23-betreiber",
    kind: "new",
    date: "2026-10-13",
    release: "2.1.0",
    issue: 646,
    credits: AFIR_OPERATORS_2_1,
    tool: "find_charging_station",
  },
  {
    id: "autobahn-verkehrsmeldungen",
    kind: "new",
    date: "2026-10-12",
    release: "2.0.2",
    issue: 43,
    credits: ["mobilithek_bab_messages", "bast_lcl"],
    tool: "check_road_status",
  },
  {
    id: "muenchen-pr-prognosen",
    kind: "new",
    date: "2026-10-11",
    release: "1.9.16",
    issue: 494,
    credits: ["muc_parken_parkhaeuser", "muc_parken_pr", "muc_parken_prognosen"],
    tool: "find_parking",
  },
  {
    id: "parkapi-baden-wuerttemberg",
    kind: "new",
    date: "2026-10-11",
    release: "1.9.16",
    issue: 493,
    credits: PARKAPI_BW,
    tool: "find_parking",
  },
  {
    id: "bw-bedarfsumleitungen",
    kind: "new",
    date: "2026-10-11",
    release: "1.9.15",
    issue: 492,
    credits: ["bw_bedarfsumleitungen"],
    tool: "check_road_status",
  },
  {
    id: "hamburg-baustellen-kameras",
    kind: "new",
    date: "2026-10-11",
    release: "1.9.15",
    issue: 490,
    credits: ["hh_bauweiser", "hh_verkehrskameras"],
    tool: "check_road_status",
  },
  {
    id: "bemas-baden-wuerttemberg",
    kind: "new",
    date: "2026-10-11",
    release: "1.9.15",
    issue: 488,
    credits: ["bemas_bw"],
    tool: "find_roadworks_ahead",
  },
  {
    id: "dwd-strassenzustand",
    kind: "new",
    date: "2026-10-11",
    release: "1.9.15",
    issue: 456,
    credits: ["dwd_road"],
    tool: "check_weather_warnings",
  },
  // --- Plans: open issues the owner labelled `planned` (2026-10-12) ---
  {
    id: "rastanlagen-lkw-stellplaetze",
    kind: "plan",
    date: "2026-10-12",
    release: null,
    issue: 623,
    credits: [],
    tool: "find_parking",
  },
  {
    id: "autobahn-umleitungsempfehlungen",
    kind: "plan",
    date: "2026-10-12",
    release: null,
    issue: 690,
    credits: [],
    tool: "check_road_status",
  },
  {
    // 2.4.3 (#904): Autohof Thiersheim's own lorry-park table (Bosch Service Solutions, CC BY 4.0) on the A93, shown
    // once beside the national table's row of the same Autohof, both credited. No occupancy: its feed is frozen and held.
    // Owner's standing yes for news (2026-10-24). Dated the 2.4.3 deploy day, like the SID entry.
    id: "lkw-parken-thiersheim",
    kind: "new",
    date: "2026-10-27",
    release: "2.4.3",
    issue: 904,
    credits: ["mobilithek_park_thiersheim_static"],
    tool: "find_parking",
  },
  {
    // 2.4.3 (#707): the Toll Collect SID — figures only after the person accepts the terms, section 2 (the site's
    // button, the assistant's elicitation). Owner's standing yes for news (2026-10-24). Dated the 2.4.3 deploy day,
    // like TERMS_EFFECTIVE.
    id: "lkw-stellplatzbelegung",
    kind: "new",
    date: "2026-10-27",
    release: "2.4.3",
    issue: 707,
    credits: ["toll_collect_sid"],
    tool: "find_parking",
  },
  {
    // 2.4.5 (#903): VBN Connect's realtime on the departure boards (get_departures, the place card, the station
    // board), third after DELFI's SIRI ET and Trip Updates; both Connect lines credited where they carried a row.
    // Owner's standing yes for news (2026-10-24).
    id: "echtzeit-vbn-connect",
    kind: "new",
    date: "2026-10-28",
    release: "2.4.5",
    issue: 903,
    credits: ["mobilithek_connect_gtfs", "mobilithek_connect_gtfs_rt"],
    tool: "get_departures",
  },
  {
    // 2.4.7 (#1099): the maps draw OpenStreetMap's streets of their frame (ODbL 1.0, credited and keyed where drawn).
    // Owner's standing yes for news (2026-10-24).
    id: "strassen-auf-den-karten",
    kind: "new",
    date: "2026-10-28",
    release: "2.4.7",
    issue: 1099,
    credits: ["osm_streets", "bast_lcl"],
    tool: "check_autobahn_traffic",
  },
  {
    // 2.5.2 (#1121): VIZ.NRW's single messages (Einzelmeldungen), enabled as the second failover twin of the NRW traffic
    // messages. Owner's standing yes for news (2026-10-24); live with 2.5.2.
    id: "einzelmeldungen-viz-nrw",
    kind: "new",
    date: "2026-11-01",
    release: "2.5.2",
    issue: 1121,
    credits: ["mobilithek_traffic_nrw_einzel"],
    tool: "check_road_status",
  },
];

/**
 * The approved entries with their words, from `news/i18n/<lang>.json`: one file per language, keyed by entry id.
 * `news.test.ts` holds every live language to every approved entry, so a language cannot ship a News page with entries
 * missing, and an id in a language file that no entry has is red too.
 */
export const NEWS_ENTRIES: readonly NewsEntry[] = PUBLISHED.map((e) => ({ ...e, text: newsTextsFor(e.id) }));

/**
 * Drafted entries the owner has not approved yet (pr-reviewer 2026-10-19: a `new` entry goes live on the
 * News page and in the Atom feeds, so an unapproved draft may not sit in NEWS_ENTRIES). A draft is NEVER
 * rendered; it only tells the credit gate that the integration has been written up, so the gate still
 * flags one that ships with no text at all. On the owner's word an entry moves into PUBLISHED, and its words from
 * `news/i18n/drafts.json` into the language files.
 */
const DRAFTS: readonly NewsFacts[] = [
  {
    // 2.6 (#1016): HELD at the 2.6.14 cut (review). The reader, the loader and the table ship in 2.6.14, but
    // `osm_speed_cameras` is filled only after the deploy (`the deploy --install-speed-cameras all` over exports re-made
    // with 2.6.14's filter), and a NewsEntry has no liveness gate — published ≠ live. This draft moves into
    // NEWS_ENTRIES, with the release that is current then and its 15 catalogue translations (the speed lane's
    // 87de3af9e carries them), once production holds the cameras. The text holds the read rule: planning only, the
    // notice on every answer, OpenStreetMap named as the source.
    id: "blitzer-aus-openstreetmap",
    kind: "new",
    date: "2026-11-12",
    release: "2.6.14",
    issue: 1016,
    credits: ["osm_speed_cameras"],
    tool: "find_speed_cameras",
  },
  {
    // 2.5.8 (#1074): DRAFTED by the pages-1074 lane 2026-11-03 — the owner approves or rewords it before the cut, and
    // it moves into NEWS_ENTRIES then. The text holds the read rules: the counts are the Autobahn GmbH's reports on the
    // motorways in the Land (data-steward), the area is the Destatis figure, and the fuel card is a link, no price.
    id: "bundeslaender-seiten",
    kind: "new",
    date: "2026-11-03",
    release: "2.5.8",
    issue: 1074,
    credits: ["destatis_gv_laender"],
    tool: "check_autobahn_traffic",
  },
  {
    // 2.3.23 (#690): HELD, not unapproved. The reader and the worker ship in 2.3.23, but the Autobahn GmbH's
    // `routing_bab` feed is empty: production holds 0 strategy rows, so nothing of it can be shown yet (published ≠
    // live). The plan entry `autobahn-umleitungsempfehlungen` stays on the News page until then. This draft moves into
    // NEWS_ENTRIES, with the release that is current then, once production holds a switched strategy. The text holds
    // the read rule: the operator's recommendation, never a route of ours, only while switched.
    id: "strategisches-routing-autobahn",
    kind: "new",
    date: "2026-10-25",
    release: "2.3.23",
    issue: 690,
    credits: ["mobilithek_routing_bab"],
    tool: "check_autobahn_traffic",
  },
  {
    // 2.4.4 (#1033, #1037): HELD, like `strategisches-routing-autobahn`. Bayern's strategic routes and the
    // Niedersachsen traffic strategies ship in 2.4.4; this draft moves into NEWS_ENTRIES, with the release that is
    // current then, once production holds a switched strategy of either (published ≠ live). The text holds the read
    // rule: the operator's recommendation, never a route of ours, only while it is switched; Bayern names no "until".
    // RB3 (#1033, 2.4.4 review S2): a strategy is called what its publisher calls it — Bayern's Messe guidance and
    // Niedersachsen's venue strategies are traffic guidance (strategic routing), never "detours", as the tools say them.
    id: "verkehrslenkung-bayern-niedersachsen",
    kind: "new",
    date: "2026-10-27",
    release: "2.4.4",
    issue: 1033,
    credits: ["mobilithek_routing_bayern", "mobilithek_routing_dvl_ni"],
    tool: "check_autobahn_traffic",
  },
  {
    // 2.2.10 (#610): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: the hours the city
    // states, never "no deliveries" where it states none.
    id: "fussgaengerzonen-aachen",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 610,
    credits: ["aachen_fussgaengerzonen"],
    tool: "check_road_status",
  },
  {
    // 2.2.12 (#573): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: a past month's median
    // for this hour of this kind of day, the month named, never a present count, a jam or free flow.
    id: "verkehrsdetektion-berlin",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.12",
    issue: 573,
    credits: ["berlin_verkehrsdetektion"],
    tool: "check_road_status",
  },
  {
    // 2.2.12 (#573): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: the city's count of
    // P+R spaces is said, occupancy is not (the dataset's rush-hour survey band is no reading).
    id: "park-and-ride-berlin",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.12",
    issue: 573,
    credits: ["berlin_park_ride"],
    tool: "find_parking",
  },
  {
    // 2.2.12 (#574): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the two register rows comes first. The text holds the read rule: a bay is named with
    // its signed rule, a sensor is said to be fitted, and no bay is ever called free (the city publishes no reading).
    id: "lieferzonen-muenchen",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.12",
    issue: 574,
    credits: ["muenchen_lieferzonen", "muenchen_3l_zonen"],
    tool: "check_road_status",
  },
  {
    // 2.2.10 (#605): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: a detour is offered
    // only while its works run, and it is the authority's signed route, never one ViaFrei computes.
    id: "umleitungsstrecken-schleswig-holstein",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 605,
    credits: ["sh_umleitungsstrecken"],
    tool: "check_road_status",
  },
  {
    // 2.2.10 (#575): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. Same read rule as Bochum's entry.
    id: "umweltzone-essen",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 575,
    credits: ["essen_umweltzone"],
    tool: "get_driving_rules",
  },
  {
    // 2.2.10 (#575): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: the city's boundary
    // decides, the national register's same zone is shown once, and no exception is claimed.
    id: "umweltzone-bochum",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 575,
    credits: ["bochum_umweltzone"],
    tool: "get_driving_rules",
  },
  {
    // 2.2.10 (#576): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: the Land's own list,
    // the nearest within 25 km, the road and both names as published, a ferry said; no queue, no opening hours.
    id: "grenzuebergaenge-brandenburg",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 576,
    credits: ["bb_grenzuebergaenge"],
    tool: "check_road_status",
  },
  {
    // 2.2.10 (#585): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: the city's list within
    // 300 m of a stop, "not listed" never "has none".
    id: "blindenampeln-frankfurt",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 585,
    credits: ["frankfurt_lsa"],
    tool: "check_station_facilities",
  },
  {
    // 2.2.10 (#583): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: the city's plan within
    // 1 km of a place, "not listed" never "not cleared".
    id: "winterdienst-karlsruhe",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 583,
    credits: ["karlsruhe_winterdienst"],
    tool: "check_road_status",
  },
  {
    // 2.2.10 (#586): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on both register rows comes first. The text holds the read rule: the city states where
    // a ban applies and not whom or when, so the answer says so and the signs on site bind; the route network is
    // no all-clear.
    id: "lkw-verbote-dresden",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 586,
    credits: ["lorry_dresden_verbotszonen", "lorry_dresden_vorrangrouten"],
    tool: "check_road_status",
  },
  {
    // 2.2.10 (#570): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: a network to apply
    // along in VEMAGS, never a permit, and no restriction data where a city publishes none.
    id: "schwertransport-netz-hamburg",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.10",
    issue: 570,
    credits: ["lorry_hh_gst_netz"],
    tool: "check_road_status",
  },
  {
    // 2.2.12 (#569): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: a count is a volume per
    // quarter hour at a counting cross-section, said once, never a jam and never free flow.
    id: "verkehrszaehlung-hamburg",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.12",
    issue: 569,
    credits: ["hh_verkehrszaehlung"],
    tool: "check_road_status",
  },
  {
    // 2.2.12 (#570): DRAFTED by ingest-dev 2026-10-19 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: a place the city keeps
    // for coaches, for parking or for setting down only, with the city's remark; never a free space.
    id: "reisebusparkplaetze-hamburg",
    kind: "new",
    date: "2026-10-19",
    release: "2.2.12",
    issue: 570,
    credits: ["hh_reisebusparkplaetze"],
    tool: "find_parking",
  },
  {
    // 2.2.13 (#570): DRAFTED by ingest-dev 2026-10-20 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: a numbered detour signed
    // for motorway traffic, by its number and the street of its nearest section; signage context, never a route
    // recommendation, never said to be in use.
    id: "bedarfsumleitungen-hamburg",
    kind: "new",
    date: "2026-10-20",
    release: "2.2.13",
    issue: 570,
    credits: ["hh_bedarfsumleitungen"],
    tool: "check_road_status",
  },
  {
    // 2.2.13 (#570): DRAFTED by ingest-dev 2026-10-20 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on the register row comes first. The text holds the read rule: the city's register of
    // on-street bays, their rules, times and counts near a place; never an occupancy, never a fee amount.
    id: "parkraum-hamburg",
    kind: "new",
    date: "2026-10-20",
    release: "2.2.13",
    issue: 570,
    credits: ["hh_parkraum"],
    tool: "find_parking",
  },
  {
    // 2.2.13 (#569): DRAFTED by ingest-dev 2026-10-20 — the owner approves or rewords it before the cut, and the
    // data-steward's ruling on both register rows comes first. The text holds the read rule: how many signal
    // installations lie near a place, at junctions and at crossings, and at how many buses register by detector
    // where the city publishes that; static inventory, never a signal state.
    id: "ampeln-hamburg",
    kind: "new",
    date: "2026-10-20",
    release: "2.2.13",
    issue: 569,
    credits: ["hh_lichtsignalanlagen", "hh_tld"],
    tool: "check_road_status",
  },
  {
    // #1183: DRAFTED by the lane-1183 agent 2026-11-08; the owner approves or rewords it before the cut, and it
    // moves into NEWS_ENTRIES then. The read rule (steward LM-2026-11-08): the lines are DB InfraGO's network,
    // simplified; the dots are the stations, neutral; the delays are a separate CC BY-SA layer; the warnings are
    // summarised per Kreis and shown for now only.
    id: "live-karte-bahn-wetter",
    kind: "new",
    date: "2026-11-08",
    release: "2.5.22",
    issue: 1183,
    credits: ["dbinfrago_streckennetz"],
    tool: "check_weather_warnings",
  },
];
export const NEWS_DRAFTS: readonly NewsEntry[] = DRAFTS.map((e) => ({ ...e, text: draftTextsFor(e.id) }));

/**
 * The credits ids that were live before the News page existed (#588, 2.0.0):
 * they shipped without an entry, and listing them all as "new" would be untrue.
 * An id that is in neither this list nor an entry's `credits` is FLAGGED by
 * `test/news.test.ts`, and `scripts/news-draft.ts` drafts its entry.
 */
export const CREDITS_BEFORE_NEWS: readonly string[] = [
  "autobahn", "delfi_rt_tu", "vbb_rt", "delfi_rt_sa", "delfi_siri_sx", "delfi_siri_et", "delfi_static", "tankerkoenig", "db_timetables", "db_stada",
  "db_fasta", "dwd", "geonames", "bkg_gvisys", "delfi_zhv", "osm", "mobilithek_nms_events", "mobilithek_roadworks_bast",
  "mobilithek_roadworks_ald_ni", "mobilithek_traffic_bw", "mobilithek_traffic_berlin", "mobilithek_traffic_koeln_events", "mobilithek_traffic_sh",
  "mobilithek_traffic_hannover", "mobilithek_roadworks_ald_sn", "mobilithek_roadworks_ald_th", "polizei_hamburg_lms",
  "mobilithek_truckpark_static_geonutzv", "mobilithek_afir_ecomovement", "mobilithek_afir_enbw_stat", "mobilithek_afir_tesla_dyn",
  "mobilithek_afir_vw_dyn", "mobilithek_afir_tesla_stat", "mobilithek_afir_vw_stat", "mobilithek_afir_enbw_dyn", "mobilithek_afir_ecomovement_dyn",
  "mobilithek_afir_eclearing_stat", "mobilithek_afir_eclearing_dyn", "bnetza_lsr", "ocpdb_chargecloud", "ocpdb_taubert",
  "mobilithek_openstation_netex", "mobilithek_openstation_siri_fm", "mobilithek_park_koeln_dyn", "mobilithek_park_nrw_parken",
  "mobilithek_park_christophorus", "mobilithek_park_christophorus_occ", "mobilithek_park_bosch_dyn", "mobilithek_park_trucklounge",
  "mobilithek_park_trucklounge_occ", "mobilithek_park_nrw_pr", "mobilithek_park_bosch_static", "mobilithek_park_koeln_static", "hamburg_park_ride",
  "hamburg_parkhaeuser", "muenster_pls", "mobilithek_park_wuppertal_dyn", "mobilithek_park_dortmund_static", "dortmund_parkhauser",
  "leipzig_pr_belegung", "leipzig_pr_standorte", "gbfs_nextbike", "gbfs_donkey", "kvb_lifts", "viafrei_rules", "viafrei_watch",
];

/** The credits ids that ship with no entry and are not from before the page: what must be drafted. */
export function uncoveredCredits(catalogueIds: readonly string[], entries: readonly NewsEntry[] = [...NEWS_ENTRIES, ...NEWS_DRAFTS], before: readonly string[] = CREDITS_BEFORE_NEWS): string[] {
  const named = new Set([...before, ...entries.flatMap((e) => e.credits)]);
  return catalogueIds.filter((id) => !named.has(id));
}

/** The entries one language can show, newest first; ties by id so two builds agree. */
export function entriesFor(lang: Lang, entries: readonly NewsEntry[] = NEWS_ENTRIES): (NewsEntry & { readonly t: NewsText })[] {
  return entries
    .flatMap((e) => {
      const t = e.text[lang];
      return t === undefined ? [] : [{ ...e, t }];
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.issue - a.issue || a.id.localeCompare(b.id));
}

/** How many entries the home's News strip shows (owner 2026-10-15: "there must be usually 7 news items"). */
export const HOME_NEWS_COUNT = 7;

/**
 * The home strip's entries, most valuable first (owner 2026-10-15: "choose the most valuable integrations and
 * features"): chosen by what a driver gains, not by date. A newer entry is not shown on the home until it is ranked
 * here, but it is on the News page at once.
 */
export const HOME_NEWS: readonly string[] = [
  // #1020: the 2.3 summary leads the home strip; it took the place of "wasserstoff-bruecken-bahnhoefe" (still on the News page)
  "viafrei-2-3",
  "live-antworten-auf-der-seite",
  "autobahn-seiten",
  "autobahn-verkehrsmeldungen",
  "ladepunkte-23-betreiber",
  "parkapi-baden-wuerttemberg",
  "dwd-strassenzustand",
];

/**
 * The home strip in one language: the ranked "new" entries this language has text for, in `HOME_NEWS` order, then the
 * newest other "new" entries until `HOME_NEWS_COUNT`. A plan never: it is not news of something shipped.
 */
export function homeNewsFor(lang: Lang, entries: readonly NewsEntry[] = NEWS_ENTRIES, ranked: readonly string[] = HOME_NEWS): (NewsEntry & { readonly t: NewsText })[] {
  const shipped = entriesFor(lang, entries).filter((e) => e.kind === "new");
  const chosen = ranked.flatMap((id) => shipped.filter((e) => e.id === id));
  const rest = shipped.filter((e) => !ranked.includes(e.id));
  return [...chosen, ...rest].slice(0, HOME_NEWS_COUNT);
}

/** The newest entry's date — the News page's `lastmod` and its feed's `updated`. */
export function newestNewsDate(entries: readonly NewsEntry[] = NEWS_ENTRIES): string {
  return entries.reduce((d, e) => (e.date > d ? e.date : d), "0000-00-00");
}
