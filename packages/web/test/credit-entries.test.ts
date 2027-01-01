/** Every credit line of every page kind leads to its source's legal entry (`credit-entries.ts`); the built pages are read by `e2e/site.e2e.ts`. */
import { readFileSync } from "node:fs";
import { textOf } from "@viafrei/design";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { CITY_SLUG } from "../e2e/api-world-city.js";
import { SID_CREDIT } from "../e2e/api-world-sid.js";
import { VG2500_CREDIT_DE } from "../src/generated/vg2500.js";
import { fuelBoardFromApi } from "../src/features/fuel-board/read.js";
import { fetchMotorwayTopFromApi } from "../src/blocks/motorway-top.js";
import { fetchStationTopFromApi } from "../src/features/station/top.js";
import { fetchTilesFromApi } from "../src/home/from-api.js";
import { answerCreditsHtml } from "../src/lib/answer-html.js";
import { registerCreditHtml } from "../src/shared/credit-lines.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { resolveStationPageFromApi } from "../src/features/station/resolve.js";
import { entryAnchor } from "../src/site/source-anchor.js";
import { withEntryLink } from "../src/site/source-entry.js";
import { holdSourceRows, listedSources, sourceCredit, sourceCredits, sourceRowsOf } from "../src/site/source-list.js";
import { RETRIEVAL_YEAR } from "../src/site/attribution-year.js";
import { creditEntries } from "./credit-entries.js";
import { renderWith, type Render } from "./invented-source.js";
import { resolvePlacePageFromApi } from "./place-page-api.js";
import { statePageOf } from "./state-page-of.js";

const NOW = new Date("2026-12-22T09:00:00Z");
const recorded = JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { data: Record<string, unknown>[] };
let api: Awaited<ReturnType<typeof startApiStandIn>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  api = await startApiStandIn({ city: { mode: "answer", clock: NOW.getTime() }, sid: { mode: "figures", place: true } });
  holdSourceRows(sourceRowsOf(recorded));
});
afterAll(async () => {
  holdSourceRows(null);
  vi.useRealTimers();
  await api.close();
});

const now = (): Date => NOW;
/** Every string of an answer's object, each on its own: the HTML as the page prints it. */
const strings = (v: unknown): string => (typeof v === "string" ? v : typeof v === "object" && v !== null ? Object.values(v).map(strings).join("\n") : "");
const place = (slug: string): Render => async (cache) => strings(await resolvePlacePageFromApi("de", slug, { cache, now }));
const motorway = (road: string): Render => async (cache) => strings(await resolveMotorwayPage("de", road, undefined, new URLSearchParams(), { cache, catalogue: cache }));
const PAGES: Readonly<Record<string, Render>> = {
  "a big city": place("koeln"),
  "a city": place(CITY_SLUG),
  "a motorway": motorway("a7"),
  "a Land": async (cache) => strings(await statePageOf("de", "nordrhein-westfalen", { cache, now })),
  "a station": async (cache) => strings(await resolveStationPageFromApi("de", "koeln-hbf", { cache, now })),
  "the motorways' top": async (cache) => strings(await fetchMotorwayTopFromApi("de", cache)),
  "the stations' top": async (cache) => strings(await fetchStationTopFromApi("de", cache)),
  "the fuel board": async (cache) => (await fuelBoardFromApi(cache, "de")) ?? "",
  "the home's tiles": async (cache) => strings(await fetchTilesFromApi("de", { cache, timeoutMs: 5000, fuel: true } as never)),
};

describe("a credit line leads to its source's legal entry", () => {
  it.each(Object.entries(PAGES))("on %s", { timeout: 60_000 }, async (_page, render) => {
    const { html } = await renderWith(api.url, render);
    const found = creditEntries(html, NOW);
    expect(found.linked).toBeGreaterThan(0);
    expect(found.without).toEqual([]);
  });
  it("under a live answer, the summary's line of the weather service included", () => {
    const entry = (sources: readonly string[], summarised = false) => ({ projection: { sources, attribution: "", ...(summarised ? { summarised: true } : {}) } }) as unknown as Parameters<typeof answerCreditsHtml>[1];
    for (const html of [answerCreditsHtml("de", entry(["autobahn", "bast_lcl"])), answerCreditsHtml("en", entry(["dwd"], true))]) {
      const found = creditEntries(html, NOW);
      expect(found.without).toEqual([]);
      expect(found.linked).toBeGreaterThan(0);
    }
    expect(registerCreditHtml(sourceCredit("bkg_gvisys")!, "de")).toContain(`#${entryAnchor("bkg_gvisys")}"`);
  });
  it("a map's base line, which its publisher prescribes, stays word for word and gets the link once the API lists the source", () => {
    expect(withEntryLink("de", VG2500_CREDIT_DE).replace(/ · <a class="credit__entry"[^>]*>[^<]*<\/a>/u, "")).toBe(VG2500_CREDIT_DE);
    const row = { ...recorded.data.find((r) => r["family"] === "bkg_gvisys")!, family: "zz_map", attribution: textOf(VG2500_CREDIT_DE), shown: true };
    holdSourceRows(sourceRowsOf({ ...recorded, data: [...recorded.data, row] }));
    expect(withEntryLink("de", VG2500_CREDIT_DE)).toContain("credit__entry");
    holdSourceRows(sourceRowsOf(recorded));
  });
  it("the truck parking read only after its terms are accepted: the one source the recorded list leaves out, linked once the API lists it", { timeout: 60_000 }, async () => {
    // the list was recorded from 2.19.0, which withheld such a source; since 2.24.0 the API lists it, with its terms
    expect(listedSources().filter((s) => s.facts === null).map((s) => s.credit.id)).toEqual(["toll_collect_sid"]);
    const row = { ...SID_CREDIT, attribution: SID_CREDIT.text, dataAsOf: null, status: "grey", shown: true };
    holdSourceRows(sourceRowsOf({ ...recorded, data: [...recorded.data, row] }));
    try {
      expect(listedSources().filter((s) => s.facts === null)).toEqual([]);
      const { html } = await renderWith(api.url, PAGES["a station"]!);
      expect(textOf(html)).toContain(SID_CREDIT.text);
      expect(html).toContain(`#${entryAnchor("toll_collect_sid")}"`);
      expect(creditEntries(html, NOW).without).toEqual([]);
    } finally {
      holdSourceRows(sourceRowsOf(recorded));
    }
  });
  it("finds each line without the link, beside a linked one too", () => {
    const text = sourceCredit("tankerkoenig")!.text;
    const linked = registerCreditHtml(sourceCredit("bkg_gvisys")!, "de").replace("</li>", ` · ${text}</li>`);
    expect(creditEntries(linked, NOW)).toEqual({ without: [expect.stringContaining(text.slice(0, 40))], linked: 1 });
    expect(creditEntries(`<p class="x">${text}</p>`, NOW).without).toHaveLength(1);
  });
  it("finds a line of the old year in the new one: an answer keeps the year it was read in", () => {
    const dated = sourceCredits().filter((c) => c.text.includes(RETRIEVAL_YEAR));
    expect(dated.length).toBeGreaterThan(9);
    for (const now of [new Date("2027-01-01T12:00:00Z"), new Date("2028-01-01T12:00:00Z")]) {
      for (const c of dated) {
        for (const year of ["2026", String(now.getUTCFullYear())]) {
          const line = c.text.replace(RETRIEVAL_YEAR, year);
          expect(creditEntries(`<p class="x">${line}</p>`, now), `${c.id} ${year}`).toEqual({ without: [expect.stringContaining(year)], linked: 0 });
        }
        expect(creditEntries(registerCreditHtml(c, "de", { now: NOW }), now), c.id).toEqual({ without: [], linked: 1 });
      }
    }
  });
});
