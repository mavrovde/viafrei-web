/** The integrations shipped from release 2.3 on, without their words. */
import type { NewsFacts } from "../types.js";

export const NEWS_FROM_2_3: readonly NewsFacts[] = [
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
