/** The plans: open issues the owner labelled `planned` (2026-10-12), without their words (`types.ts` `NEWS_KINDS`). */
import type { NewsFacts } from "../types.js";

export const NEWS_PLANS: readonly NewsFacts[] = [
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
  // the three of the owner's order of 2026-12-31, all under one issue of this repository
  {
    id: "suche-nach-allem",
    kind: "plan",
    date: "2026-12-31",
    release: null,
    issue: 358,
    credits: [],
    tool: "find_poi",
  },
  {
    id: "laengste-sperrungen-zeitraum",
    kind: "plan",
    date: "2026-12-31",
    release: null,
    issue: 358,
    credits: [],
    tool: "check_autobahn_traffic",
  },
  {
    id: "uebrige-quellen-umziehen",
    kind: "plan",
    date: "2026-12-31",
    release: null,
    issue: 358,
    credits: [],
    tool: "check_road_status",
  },
];
