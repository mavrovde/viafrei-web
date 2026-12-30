/** The sitemaps' store holds of a catalogue record what the site reads of it, so every list fits its share of the heap (viafrei-web#358). */
import { describe, expect, it } from "vitest";
import type { ApiEnvelope } from "../src/api/client.js";
import { trimListAnswer } from "../src/lib/sitemap-api.js";

const envelope = (data: unknown): ApiEnvelope<unknown> => ({ data, meta: { page: { hasMore: false, nextCursor: null }, query: { kind: "fuel" }, terms: { url: "x" } } }) as unknown as ApiEnvelope<unknown>;
const EMPTY = { name: null, town: null, land: null, category: null, municipalityCode: null, permanent: null, sourceFamily: null, odblDatabases: [] };

describe("the sitemaps' store", () => {
  it("holds a record's slug and day, and a place's name and key; nothing it does not read, nothing empty", () => {
    const items = [
      { ...EMPTY, slug: "beispiel-koeln-abcdefghij", lastModified: "2026-12-01T00:00:00.000Z", town: "Köln", sourceFamily: "x" },
      { ...EMPTY, slug: "koeln", lastModified: null, name: "Köln", municipalityCode: "05315000" },
      { ...EMPTY, slug: "b51", lastModified: null, permanent: true },
    ];
    const kept = trimListAnswer("/v1/catalogue/{kind}", envelope({ kind: "fuel", total: 3, items, odblOffer: null }));
    expect((kept.data as { items: unknown }).items).toEqual([
      { slug: "beispiel-koeln-abcdefghij", lastModified: "2026-12-01T00:00:00.000Z" },
      { slug: "koeln", lastModified: null, name: "Köln", municipalityCode: "05315000" },
      { slug: "b51", lastModified: null, permanent: true },
    ]);
    expect(kept.meta).toEqual({ page: { hasMore: false, nextCursor: null } });
  });
  it("mends no record: one without a slug or a day, or that is none, stays one", () => {
    const items = [{ lastModified: null }, { slug: "x" }, { slug: null, lastModified: 5 }, "x"];
    expect((trimListAnswer("/v1/catalogue/{kind}", envelope({ kind: "fuel", total: 4, items })).data as { items: unknown }).items).toEqual(items);
  });
  it("leaves another list's rows as they came", () => {
    const data = [{ road: "A1", exits: [{ id: "58:1:1", town: null }] }];
    expect(trimListAnswer("/v1/motorways", envelope(data)).data).toEqual(data);
  });
});
