/**
 * The shared bikes under a place's stops (#711, prod 0.11.7's `sharingHtml`; owner 2026-12-14, option A: the bundle's
 * stops card carries `sharing`). Written from the equal world's v0.11.7 Köln rows (`sharingPart`): three KVB-Rad stations
 * with a bike, one empty, two Donkey Republic bikes; the time of the newest count; each publisher's line beside the list.
 */
import { describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { distanceText } from "../src/blocks/place-fuel.js";
import { SHARING_RADIUS_M, sharingHtml } from "../src/blocks/place-sharing.js";
import { renderPlaceCards, type PlaceCardReads } from "../src/blocks/place-cards.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { sharingPart } from "../e2e/api-world-equal.js";
import { NOW } from "../e2e/fixture-world.js";
import { snapshotOf } from "./api-mock.js";

type Env = { data: unknown; meta: BlockRead["meta"] };
const sources = snapshotOf<Env>("listSources");
if (sources === undefined) throw new Error("no recorded listSources");
const GBFS = sources.meta.attribution.filter((a) => a.family === "gbfs_nextbike" || a.family === "gbfs_donkey");
const stops = snapshotOf<Env>("listStopBoards");
if (stops === undefined) throw new Error("no recorded listStopBoards");
const read = (sharing: unknown): BlockRead => ({
  data: { ...(stops.data as object), ...(sharing === undefined ? {} : { sharing }) },
  meta: { ...stops.meta, attribution: [...stops.meta.attribution, ...GBFS], notesByFamily: {} },
  heldMs: 0,
  stale: false,
});

describe("the shared bikes under the stops (0.11.7's sharingHtml)", () => {
  it("list the three nearest stations with a bike, the free-floating bikes, the time of the count and each publisher's line", () => {
    const html = sharingHtml("de", read(sharingPart()), NOW);
    const box = first(html, "div.pcard__sharing");
    expect(box).not.toBeNull();
    const lines = all(html, ".pcard__note").map(text);
    expect(lines[0]).toBe("Leihräder im Umkreis von 1,0 km");
    expect(all(html, "li").map((li) => text(li).split(" · ").slice(0, 3).join(" · "))).toEqual([
      "Neumarkt KVB-Rad · 4 Räder frei, davon 1 E-Rad · 200 m",
      "Dom/Hbf KVB-Rad · 7 Räder frei · 250 m",
      "Appellhofplatz KVB-Rad · 2 Räder frei, davon 2 E-Räder · 600 m",
    ]);
    expect(lines.slice(1)).toEqual(["Ohne Station: 2 frei abgestellte Räder, das nächste 350 m entfernt (davon 1 E-Rad)", "Stand 09:58"]);
    const credits = text(box ?? html);
    for (const a of GBFS) expect(credits).toContain(a.text);
  });

  it("say how many stations stand near with no bike when none has one, credited by their feed alone", () => {
    const part = sharingPart();
    const empty = { ...part, stations: (part["stations"] as Record<string, unknown>[]).map((x) => ({ ...x, available: false, bikes: 0 })), vehicles: { count: 0, electric: 0, atLeast: false, nearest: [] } };
    const html = sharingHtml("de", read(empty), NOW);
    expect(all(html, "li")).toEqual([]);
    expect(all(html, ".pcard__note").map(text)).toEqual(["Leihräder im Umkreis von 1,0 km", "4 Leihrad-Stationen im Umkreis, laut aktueller Zählung keine mit ausleihbarem Rad"]);
    expect(text(first(html, "div.pcard__sharing") ?? html)).not.toContain("Donkey");
  });

  it("write nothing for an answer without the part, or with nothing near", () => {
    expect(sharingHtml("de", read(undefined), NOW)).toBe("");
    expect(sharingHtml("de", read({ stations: [], stationsInRadius: 0, vehicles: { count: 0, electric: 0, atLeast: false, nearest: [] } }), NOW)).toBe("");
  });

  it("stand under the stops card's sources, in every language", () => {
    for (const lang of LIVE_LANGS) {
      const reads: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: read(sharingPart()), speed: null };
      const page = renderPlaceCards(lang, reads, { label: "Köln", slug: "koeln", now: NOW });
      const from = page.indexOf('id="pcard-stations"');
      const card = page.slice(from, page.indexOf("</article>", from));
      expect(card.indexOf('class="pcard__sharing"'), lang).toBeGreaterThan(card.indexOf('class="pcard__foot"'));
      expect(card.indexOf('class="pcard__foot"'), lang).toBeGreaterThan(0);
      expect(text(first(card, "div.pcard__sharing") ?? ""), lang).toContain(fill(BLOCKS_COPY[lang].place.sharing.lead, { d: distanceText(lang, SHARING_RADIUS_M) }));
    }
  });
});
