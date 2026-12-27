/**
 * Drafted entries the owner has not approved yet (pr-reviewer 2026-10-19: a `new` entry goes live on the
 * News page and in the Atom feeds, so an unapproved draft may not sit in NEWS_ENTRIES). A draft is NEVER
 * rendered; it only tells the credit gate that the integration has been written up, so the gate still
 * flags one that ships with no text at all. On the owner's word an entry moves into the file of its release, and its words from
 * `news/i18n/drafts.json` into the language files.
 */
import type { NewsFacts } from "../types.js";
import { DRAFTS_2_2 } from "./drafts-2-2.js";

export const DRAFTS: readonly NewsFacts[] = [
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
  ...DRAFTS_2_2,
];
