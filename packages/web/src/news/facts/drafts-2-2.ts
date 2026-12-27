/** The drafts of the 2.2 releases, held (`drafts.ts`). */
import type { NewsFacts } from "../types.js";

export const DRAFTS_2_2: readonly NewsFacts[] = [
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
];
