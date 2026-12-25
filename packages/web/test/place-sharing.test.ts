/**
 * The shared bikes under a place's stops (#711, prod 0.11.7's `sharingHtml`; owner 2026-12-14, option A: the bundle's
 * stops card carries `sharing`). Written from the equal world's v0.11.7 Köln rows (`sharingPart`): three KVB-Rad stations
 * with a bike, one empty, two Donkey Republic bikes; the time of the newest count; each publisher's line beside the list.
 */
import { describe, expect, it } from "vitest";
import { all, first, parse, text } from "@viafrei/design/testing";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { distanceText } from "../src/blocks/place-fuel.js";
import { sharingHtml } from "../src/blocks/place-sharing.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import { withBundleNotes, type PlaceCardReads } from "../src/features/place/reads.js";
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
    const credits = text(box ?? parse(html).root);
    for (const a of GBFS) expect(credits).toContain(a.text);
  });

  it("say how many stations stand near with no bike when none has one, credited by their feed alone", () => {
    const part = sharingPart();
    const empty = { ...part, stations: (part["stations"] as Record<string, unknown>[]).map((x) => ({ ...x, available: false, bikes: 0 })), vehicles: { count: 0, electric: 0, atLeast: false, nearest: [] } };
    const html = sharingHtml("de", read(empty), NOW);
    expect(all(html, "li")).toEqual([]);
    expect(all(html, ".pcard__note").map(text)).toEqual(["Leihräder im Umkreis von 1,0 km", "4 Leihrad-Stationen im Umkreis, laut aktueller Zählung keine mit ausleihbarem Rad"]);
    expect(text(first(html, "div.pcard__sharing") ?? parse(html).root)).not.toContain("Donkey");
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
      expect(text(first(card, "div.pcard__sharing") ?? parse("").root), lang).toContain(fill(BLOCKS_COPY[lang].place.sharing.lead, { d: distanceText(lang, 1_000) }));
    }
  });

  it("print the bundle's licence note of a family beside that family's credit (meta.notesByFamily)", () => {
    const note = { condition: ["Nur zur Information."], purpose: [] };
    const meta = { ...stops.meta, attribution: [...stops.meta.attribution, ...GBFS], notesByFamily: {} } as unknown as Record<string, unknown>;
    const merged = withBundleNotes(meta, { gbfs_nextbike: note, not_credited: note }) as { notesByFamily: Record<string, unknown> };
    expect(merged.notesByFamily).toEqual({ gbfs_nextbike: note });
    // the card's own note wins
    const own = { condition: ["eigene"], purpose: [] };
    expect((withBundleNotes({ ...meta, notesByFamily: { gbfs_nextbike: own } }, { gbfs_nextbike: note }) as { notesByFamily: unknown }).notesByFamily).toEqual({ gbfs_nextbike: own });
    // a card whose notes are not split by family keeps them printed once after its credits: nothing is merged
    const loose = { ...meta, notes: { condition: ["Stand ungeprüft."], purpose: [] } };
    expect(withBundleNotes(loose, { gbfs_nextbike: note })).toBe(loose);
    const r: BlockRead = { ...read(sharingPart()), meta: { ...read(sharingPart()).meta, notesByFamily: { gbfs_nextbike: note } } };
    const line = all(sharingHtml("de", r, NOW), "p").map(text).find((x) => x.includes("nextbike"));
    expect(line).toContain("Nur zur Information.");
  });

  it("name the ring the answer states (radiusM) in the lead, and leave the distance out when it states none", () => {
    const lead = (sharing: unknown): string => text(first(sharingHtml("de", read(sharing), NOW), "strong")!);
    expect(lead(sharingPart())).toBe(fill(BLOCKS_COPY.de.place.sharing.lead, { d: distanceText("de", 1_000) }));
    expect(lead({ ...sharingPart(), radiusM: 750 })).toBe(fill(BLOCKS_COPY.de.place.sharing.lead, { d: distanceText("de", 750) }));
    expect(lead(Object.fromEntries(Object.entries(sharingPart()).filter(([k]) => k !== "radiusM")))).toBe("Leihräder in der Nähe");
  });

  it("credit every feed a printed count counts, past the rows it lists", () => {
    const donkey = { distanceM: 340, vehicleType: "bicycle", propulsion: "human", rangeLeftM: null, sourceFamily: "gbfs_donkey" };
    // five bikes counted, the nearest one listed: the count's second feed is credited by the count alone
    const bikes = { stations: [], stationsInRadius: 0, vehicles: { count: 5, electric: 0, atLeast: false, nearest: [donkey], sourceFamilies: ["gbfs_donkey", "gbfs_nextbike"] } };
    const credits = (sharing: unknown): string => all(sharingHtml("de", read(sharing), NOW), "p").map(text).join(" | ");
    expect(credits(bikes)).toContain("Donkey");
    expect(credits(bikes)).toMatch(/nextbike/iu);
    // "N stations near, none with a bike": every feed of the stations it counts
    const empty = { radiusM: 1_000, stations: [], stationsInRadius: 4, stationsSourceFamilies: ["gbfs_nextbike"], vehicles: { count: 0, electric: 0, atLeast: false, nearest: [], sourceFamilies: ["gbfs_donkey"] } };
    expect(credits(empty)).toMatch(/nextbike/iu);
    // no count printed (no bike near): its feed is not credited
    expect(credits(empty)).not.toContain("Donkey");
  });

  it("write nothing for the API's recorded bundle example, whose sharing part is empty", () => {
    const empty = { stations: [], stationsInRadius: 0, vehicles: { count: 0, electric: 0, atLeast: false, nearest: [] } };
    expect(sharingHtml("de", read(empty), NOW)).toBe("");
  });
});
