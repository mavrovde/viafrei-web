/** Every page kind with lists, rendered from the API stand-in. Imported anew after `vi.resetModules()`, it reads the settings of that moment. */
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { CITY_SLUG } from "../e2e/api-world-city.js";
import { fetchMotorwayTopFromApi } from "../src/blocks/motorway-top.js";
import { fetchStationTopFromApi } from "../src/blocks/station-top.js";
import { fetchTilesFromApi } from "../src/home/from-api.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { resolveStatePageFromApi } from "../src/lib/state-page.js";
import { resolveStationPageFromApi } from "../src/lib/station-page.js";
import { renderWith, type Render } from "./invented-source.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";

const strings = (v: unknown): string => (typeof v === "string" ? v : typeof v === "object" && v !== null ? Object.values(v).map(strings).join("\n") : "");
const place = (slug: string): Render => async (cache) => strings(await resolvePlacePageFromApi("de", slug, { cache, cardsBundle: true }));
export const PAGES_OF_LISTS: Readonly<Record<string, Render>> = {
  "a big city": place("koeln"),
  "a city": place(CITY_SLUG),
  "a motorway": async (cache) => strings(await resolveMotorwayPage("de", "a7", undefined, new URLSearchParams(), { cache, catalogue: cache, cardsBundle: true })),
  "a Land": async (cache) => strings(await resolveStatePageFromApi("de", "nordrhein-westfalen", { cache })),
  "a station": async (cache) => strings(await resolveStationPageFromApi("de", "koeln-hbf", { cache, cardsBundle: true })),
  "the motorways' top": async (cache) => strings(await fetchMotorwayTopFromApi("de", cache)),
  "the stations' top": async (cache) => strings(await fetchStationTopFromApi("de", cache)),
  "the home's tiles": async (cache) => strings(await fetchTilesFromApi("de", { cache, timeoutMs: 5000, fuel: true } as never)),
};
/** The HTML of one of them. */
export async function listHtmlOf(page: string): Promise<string> {
  const api = await startApiStandIn({ city: { mode: "answer" }, sid: { mode: "figures", place: true } });
  try {
    return (await renderWith(api.url, PAGES_OF_LISTS[page]!)).html;
  } finally {
    await api.close();
  }
}
