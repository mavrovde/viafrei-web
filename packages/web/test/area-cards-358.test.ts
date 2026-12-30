/**
 * The cards around an object (an exit's, a station's, a charging site's, a filling station's) that did not come: a person's
 * page asks for them again, and whoever keeps the answer reads that they could not be read (viafrei-web#358).
 */
import { all, text } from "@viafrei/design/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiCache } from "../src/api/cache.js";
import { placeCardsArea } from "../src/features/place/set.js";
import { renderStationPage } from "../src/features/station/page.js";
import { t } from "../src/i18n/index.js";
import { AGENT_CLASSES, type AgentClass, withAgentClass } from "../src/lib/agent-class.js";
import { cardsLater } from "../src/lib/place-cards-later.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { API_BASE, exampleOf } from "./api-mock.js";
import type { BlockRead } from "../src/blocks/common.js";

const area = (cls: AgentClass | null, lang: (typeof LIVE_LANGS)[number] = "de") => {
  const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: () => Promise.resolve(new Response("", { status: 503 })), env: {} });
  return withAgentClass(cls, () => placeCardsArea(cache, lang, "50.94130,6.95830", "Köln", { timeoutMs: 200, place: null }));
};

describe("the cards around an object", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("a person's page waits for them and asks again", async () => {
    const a = await area(null);
    expect(a.kind).toBe("loading");
  });
  it.each(AGENT_CLASSES)("a client of the class %s reads one sentence, that they cannot be read now: no loading sentence, no empty frame, no way to ask again", async (cls) => {
    for (const lang of LIVE_LANGS) {
      const a = await area(cls, lang);
      const html = a.kind === "none" ? "" : a.html;
      expect(a.kind, lang).toBe("error");
      expect(all(html, "p").map((p) => text(p)), lang).toEqual([t(lang, "tile.errorNote")]);
      expect(html, lang).not.toContain(t(lang, "tile.loading"));
      expect(html, lang).not.toContain("--loading");
    }
  });
  it("the frames the page's script fills are for a person alone", () => {
    vi.stubEnv("WEB_FRAGMENT_KEY", "7e57".repeat(16));
    expect(withAgentClass(null, () => cardsLater())).toBe(true);
    for (const cls of AGENT_CLASSES) expect(withAgentClass(cls, () => cardsLater()), cls).toBe(false);
  });
});

describe("a station's live cards", () => {
  const page = exampleOf<{ data: unknown; meta: unknown }>("getStationPage");
  const read = { ...page, heldMs: 0, stale: false } as unknown as BlockRead;
  const html = (cls: AgentClass | null): string => withAgentClass(cls, () => renderStationPage("de", { page: read, board: null, arrivals: null, lifts: null, liveLate: true }, new Date("2026-12-29T10:00:00Z")))?.html ?? expect.fail("no page");
  it("that did not come in time load for a person, and say each that it cannot be read to anybody else", () => {
    expect(html(null)).toContain("stpart--loading");
    for (const cls of AGENT_CLASSES) {
      expect(html(cls), cls).not.toContain("--loading");
      expect(html(cls), cls).toContain('id="pcard-station-board"');
    }
  });
});
