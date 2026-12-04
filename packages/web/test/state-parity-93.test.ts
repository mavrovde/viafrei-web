/**
 * viafrei-web#93: the Land page from the API holds every block and link kind today's page holds. The expected
 * headings are RECORDED from the live site's Nordrhein-Westfalen page on 2026-12-03 (rendered by today's source,
 * read from the web origin), figures replaced by `#`; the headings of blocks that hold live content only on some days
 * (the jams, the long closures, the late-trip cities) are expected here because the reads below carry that content.
 * The reads are the recorded `api-snapshots/` answers with the proposed fields (as state-page-13's), every one
 * answering, so a heading missing here is a block the API renderer does not write, not a read that failed.
 */
import { afterEach, describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import { resolveStatePageFromApi } from "../src/lib/state-page.js";
import type { Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, problem, snapshotOf, withAddedFields, type ApiMock, type MockReply } from "./api-mock.js";

type Env = { data: unknown; meta: Record<string, unknown> & { generatedAt: string } };
const snap = (id: string): Env => {
  const s = snapshotOf<Env>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return structuredClone(s);
};
const ok = (body: unknown): MockReply => ({ status: 200, body });
const NOW = new Date(snap("listStateRoadConditions").meta.generatedAt);
const NRW = "nordrhein-westfalen";
const FIELDS = ["StateConditionsData.roads", "AreaPunctuality.slug", "AffectedStation.slug", "AffectedStation.displayName"];

/** FIXTURE, SYNTHETIC: the recording held no jam and no long closure; its first situation as one of each kind asked. */
const asKind = (kind: string): Env => {
  const s = snap("listStateRoadConditions");
  const d = s.data as { situations: Record<string, unknown>[] };
  const base = d.situations[0] ?? {};
  d.situations = [{ ...base, id: `fixture:${kind}`, kind, road: "A1", headline: "A1 | Beispielort - Musterort", lengthM: 2900, delayMin: 14, validity: { ...(base["validity"] as object | undefined), from: "2026-11-29T08:00:00Z" } }];
  return s;
};
const roads = (url: URL): MockReply => {
  const k = url.searchParams.get("kinds");
  if (k === "jam" || k === "closure") return ok(withAddedFields("listStateRoadConditions", asKind(k), FIELDS.slice(0, 1)));
  const s = snap("listStateRoadConditions");
  (s.data as { state: string }).state = url.pathname.split("/")[3] ?? "";
  return ok(withAddedFields("listStateRoadConditions", s, FIELDS.slice(0, 1)));
};
const facts = (url: URL): MockReply => (url.pathname === "/v1/states/05/facts" ? ok(exampleOf("getStateFacts")) : problem(404, "not-found"));
const timeline = (url: URL): MockReply => (url.pathname === "/v1/states/05/timeline" ? ok(exampleOf("getStateTimeline")) : problem(404, "not-found"));

let mocks: ApiMock[] = [];
afterEach(() => {
  for (const m of mocks) m.assertClean();
  mocks = [];
});
const page = async (lang: Lang): Promise<string> => {
  const m = createApiMock({ fields: FIELDS, offered: ["getStateFacts", "getStateTimeline", "listStateRoadConditions.starting", "listAffectedStations.state"], respond: { listStateRoadConditions: roads, getStateFacts: facts, getStateTimeline: timeline } });
  mocks.push(m);
  const a = await resolveStatePageFromApi(lang, NRW, { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), now: () => NOW });
  if (a.kind !== "page") throw new Error(`no page: ${a.kind}`);
  return a.head.html;
};
const shape = (s: string): string => s.replace(/\d+(?:[.,]\d+)*/gu, "#").replace(/\s+/gu, " ").trim();
const headings = (html: string): string[] => ["h1", "h2", "h3"].flatMap((h) => all(html, h).map((e) => shape(text(e))));
const linkKinds = (html: string, lang: Lang): Set<string> =>
  new Set(
    all(html, "a").flatMap((e) => {
      const k = /^\/[a-z]{2}\/(autobahn|place|station|state)\//u.exec(e.attrs["href"] ?? "")?.[1];
      return k === undefined ? [] : [`/${lang}/${k}/*`];
    }),
  );

/**
 * RECORDED 2026-12-03 from https://viafrei.de/{de,en}/state/nordrhein-westfalen, figures as `#`: the headings of the
 * page's fragment. The h1 and "Ask your AI" come from the page shell around it, which the switch kept.
 */
const TODAY: Readonly<Record<"de" | "en", readonly string[]>> = {
  de: [
    "Karte",
    "Straßen #",
    "Die längsten Staus",
    "Heute, Stunde für Stunde",
    "Autobahnen mit Meldungen",
    "Baustellen, die in den nächsten # Tagen beginnen",
    "Vollsperrungen seit mehr als einem Tag",
    "Bahn und Nahverkehr",
    "Kreisfreie Städte mit dem höchsten Anteil verspäteter Fahrten",
    "Bahnhöfe mit den meisten Ausfällen und Verspätungen",
    "Störungsmeldungen der Verkehrsverbünde",
    "Wetter",
    "Laden, Parken, Lkw",
    "Die größten Städte",
    "Fakten",
  ],
  en: [
    "Map",
    "Roads #",
    "The longest jams",
    "Today, hour by hour",
    "Motorways with reports",
    "Roadworks starting in the next # days",
    "Full closures for more than a day",
    "Rail and local transport",
    "Independent cities with the largest share of late trips",
    "Stations with the most cancellations and delays",
    "Service alerts of the transport associations",
    "Weather",
    "Charging, parking, lorries",
    "The largest towns",
    "Facts",
  ],
};
/** RECORDED 2026-12-03: the link kinds every Land page of today's site carries in its main. */
const LINK_KINDS = ["autobahn", "place", "station", "state"] as const;

describe("viafrei-web#93: the Land page from the API holds today's blocks", () => {
  for (const lang of ["de", "en"] as const) {
    it(`${lang}: every heading of today's page`, async () => {
      const got = headings(await page(lang));
      expect(TODAY[lang].filter((h) => !got.includes(h))).toEqual([]);
    });
    it(`${lang}: every link kind of today's page`, async () => {
      const got = linkKinds(await page(lang), lang);
      expect(LINK_KINDS.map((k) => `/${lang}/${k}/*`).filter((k) => !got.has(k))).toEqual([]);
    });
  }
});
