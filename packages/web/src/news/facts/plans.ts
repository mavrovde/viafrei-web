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
];
