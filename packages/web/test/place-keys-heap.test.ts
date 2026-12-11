/**
 * The place keys kept per slug and per pick (`lib/place.ts`) are held within their share of the old space
 * (`lib/heap-budget.ts` `place`), counted by what each answer holds, never by a bare count: a walk over ~12 000
 * distinct slugs (every Gemeinde) and as many picks stays under the bound, and what the heap really holds for them is
 * never more than what is counted.
 */
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TileFetchOptions } from "../src/lib/tiles.js";

const MiB = 1024 * 1024;
/** The place share on the production flags' 96 MiB old space. */
const PROD_PLACE_BYTES = Math.floor(96 * MiB * 0.02);
const N = 12_000;
const TOWNS = ["Bad Münstereifel", "Neustadt an der Weinstraße", "Garmisch-Partenkirchen", "Köln", "Sankt Peter-Ording", "Frankfurt am Main", "Oberstdorf"] as const;

/** A distinct slug for `i`, its number in letters (a place slug carries no run of five digits, `isPlaceSlug`). */
const slugOf = (i: number): string => `${TOWNS[i % TOWNS.length]!.toLowerCase().replaceAll("ü", "ue").replaceAll("ö", "oe").replaceAll("ß", "ss").replace(/[^a-z]+/gu, "-")}-${i.toString(26).replace(/\d/gu, (d) => "qrstuvwxyz"[Number(d)]!)}`;
/** The `i` of `slugOf(i)`; 0 for any other slug. */
const indexOfSlug = (slug: string): number => {
  const n = parseInt((slug.split("-").at(-1) ?? "").replace(/[q-z]/gu, (c) => String("qrstuvwxyz".indexOf(c))), 26);
  return Number.isFinite(n) && slugOf(n) === slug ? n : 0;
};
const pickOf =(i: number): string => (i % 2 === 0 ? `dst:${String(100_000_000 + i)}` : `plz:${String(10_000 + i).padStart(5, "0")}`);

/** A digest answering every slug with a key and a name, and every pick with a point. */
const digest: TileFetchOptions = {
  baseUrl: "http://digest.test",
  timeoutMs: 5000,
  fetchImpl: (url) => {
    const u = new URL(url);
    const slug = u.searchParams.get("slug");
    const i = slug === null ? Number((u.searchParams.get("pick") ?? "0").replace(/\D/gu, "").slice(-6)) : indexOfSlug(slug);
    const html = slug === null ? `<p class="place-key">pt:${(47 + (i % 7) + 0.123456).toFixed(6)},${(6 + (i % 9) + 0.654321).toFixed(6)}</p>` : `<p class="place-key">ags:${String(10_000_000 + i).slice(0, 8)}</p>`;
    const headers: Record<string, string> = { "content-type": "text/html; charset=utf-8", ...(slug === null ? {} : { "place-label": encodeURIComponent(`${TOWNS[i % TOWNS.length]!} ${String(i)}`) }) };
    return Promise.resolve({ status: 200, headers: { get: (n: string) => headers[n] ?? null }, text: () => Promise.resolve(html) } as never);
  },
};

function liveHeap(): number {
  setFlagsFromString("--expose-gc");
  const gc = runInNewContext("gc") as () => void;
  gc();
  gc();
  return process.memoryUsage().heapUsed;
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("the place keys within their share of the old space", () => {
  it("12 000 distinct slugs and 12 000 picks stay under the production share, the oldest given back", async () => {
    vi.stubEnv("WEB_PLACE_STORE_CEILING_BYTES", String(PROD_PLACE_BYTES));
    vi.resetModules();
    const place = await import("../src/lib/place.js");
    expect(place.PLACE_KEYS_BYTES).toBe(PROD_PLACE_BYTES);
    place.resetSlugKeys();
    let most = 0;
    for (let i = 0; i < N; i++) {
      expect(await place.placeKeyOfSlug(slugOf(i), digest)).toMatch(/^ags:\d{8}$/u);
      most = Math.max(most, place.placeKeysKept().bytes);
    }
    for (let i = 0; i < N; i++) {
      expect(await place.placePointOfPick(pickOf(i), digest)).toMatch(/^pt:/u);
      most = Math.max(most, place.placeKeysKept().bytes);
    }
    const kept = place.placeKeysKept();
    expect(most).toBeLessThanOrEqual(PROD_PLACE_BYTES);
    expect(kept.slugs + kept.picks).toBeLessThan(2 * N);
    expect(kept.slugs).toBeGreaterThan(0);
    expect(kept.picks).toBeGreaterThan(0);
    // the newest are kept, the oldest given back (and asked of the digest again)
    expect(place.placeNameOfSlug(slugOf(N - 1))).toBe(`${TOWNS[(N - 1) % TOWNS.length]!} ${String(N - 1)}`);
    expect(place.placeNameOfSlug(slugOf(0))).toBeNull();
    // every slug given back took its name and re-ask instant with it
    expect(place.placeKeyOrphans()).toBe(0);
    place.resetSlugKeys();
    expect(place.placeKeysKept()).toEqual({ slugs: 0, picks: 0, bytes: 0 });
  });

  it("what the heap holds for every Gemeinde's slug, key and name and 12 000 picks is never above what is counted", async () => {
    const place = await import("../src/lib/place.js");
    place.resetSlugKeys();
    expect(place.PLACE_KEYS_BYTES).toBeGreaterThanOrEqual(8 * MiB * 0.99); // this process's heap: the 8 MiB ceiling, so all are kept
    // one of each first, so the fetch and URL machinery they load is not counted as theirs
    await place.placeKeyOfSlug("warm-up", digest);
    await place.placePointOfPick("plz:99999", digest);
    place.resetSlugKeys();
    const before = liveHeap();
    for (let i = 0; i < N; i++) await place.placeKeyOfSlug(slugOf(i), digest);
    for (let i = 0; i < N; i++) await place.placePointOfPick(pickOf(i), digest);
    const real = liveHeap() - before;
    const kept = place.placeKeysKept();
    expect(kept).toMatchObject({ slugs: N, picks: N });
    expect(real, `real ${String(real)}, counted ${String(kept.bytes)}`).toBeLessThanOrEqual(kept.bytes);
    expect(kept.bytes).toBeLessThanOrEqual(place.PLACE_KEYS_BYTES);
    place.resetSlugKeys();
  });

  it("a name that comes after the key is counted with its slug, in place of the re-ask instant", async () => {
    const place = await import("../src/lib/place.js");
    place.resetSlugKeys();
    let named = false;
    const late: TileFetchOptions = {
      ...digest,
      fetchImpl: (url, init) =>
        digest.fetchImpl!(url, init).then((r) => (named ? r : ({ ...r, headers: { get: (n: string) => (n === "place-label" ? null : r.headers.get(n)) } } as never))),
    };
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    try {
      expect(await place.placeKeyOfSlug("koeln", late)).toMatch(/^ags:/u);
      const keyOnly = place.placeKeysKept().bytes;
      // slug + key + the re-ask instant: (24 + 5) + 128 + (24 + 12) + 128 + 16
      expect(keyOnly).toBe(337);
      named = true;
      now.mockReturnValue(1_000_000 + place.SLUG_NAME_RETRY_MS);
      expect(await place.placeKeyOfSlug("koeln", late)).toMatch(/^ags:/u);
      const name = place.placeNameOfSlug("koeln")!;
      // the instant gone, the name kept beside the key
      expect(place.placeKeysKept().bytes).toBe(keyOnly - 128 - 16 + 128 + 24 + name.length);
    } finally {
      now.mockRestore();
      place.resetSlugKeys();
    }
  });

  it("two asks of one slug or one pick that both arrive are counted once", async () => {
    const place = await import("../src/lib/place.js");
    place.resetSlugKeys();
    await place.placeKeyOfSlug("koeln", digest);
    await place.placePointOfPick("plz:10115", digest);
    const once = place.placeKeysKept();
    place.resetSlugKeys();
    await Promise.all([place.placeKeyOfSlug("koeln", digest), place.placeKeyOfSlug("koeln", digest), place.placePointOfPick("plz:10115", digest), place.placePointOfPick("plz:10115", digest)]);
    expect(place.placeKeysKept()).toEqual(once);
    place.resetSlugKeys();
  });

  it("a slug given back while its failing re-ask is pending keeps no re-ask instant", async () => {
    vi.stubEnv("WEB_PLACE_STORE_CEILING_BYTES", "838861");
    vi.resetModules();
    const place = await import("../src/lib/place.js");
    place.resetSlugKeys();
    const unnamed: TileFetchOptions = {
      ...digest,
      fetchImpl: (url, init) => digest.fetchImpl!(url, init).then((r) => ({ ...r, headers: { get: (n: string) => (n === "place-label" ? null : r.headers.get(n)) } }) as never),
    };
    let answer: (status: number) => void = () => undefined;
    const pending: TileFetchOptions = {
      ...digest,
      fetchImpl: () => new Promise((resolve) => {
        answer = (status) => resolve({ status, headers: { get: () => null }, text: () => Promise.resolve("") } as never);
      }),
    };
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    try {
      // a key kept without a name, then its re-ask, which the digest answers only after the slug is given back
      expect(await place.placeKeyOfSlug("koeln", unnamed)).toMatch(/^ags:/u);
      now.mockReturnValue(1_000_000 + place.SLUG_NAME_RETRY_MS);
      const reask = place.placeKeyOfSlug("koeln", pending);
      for (let i = 0; i < 4_000; i++) await place.placeKeyOfSlug(slugOf(i), digest);
      expect(place.placeKeysKept().bytes).toBeLessThanOrEqual(place.PLACE_KEYS_BYTES);
      answer(503);
      // the key held when it was asked is still the answer, but nothing is kept for the slug
      expect(await reask).toMatch(/^ags:/u);
      expect(place.placeKeyOrphans()).toBe(0);
    } finally {
      now.mockRestore();
      place.resetSlugKeys();
    }
  });

  it("when only the answer just kept is left and the count is still over, it is given back and the fit ends", async () => {
    vi.stubEnv("WEB_PLACE_STORE_CEILING_BYTES", "838861");
    vi.resetModules();
    const place = await import("../src/lib/place.js");
    place.resetSlugKeys();
    await place.placeKeyOfSlug("koeln", digest);
    await place.placePointOfPick("plz:10115", digest);
    // a count drifted above the bound with nothing kept to give back for it: the fit must not spin
    place.driftPlaceKeysCount(2 * place.PLACE_KEYS_BYTES);
    expect(await place.placeKeyOfSlug("bonn", digest)).toMatch(/^ags:/u);
    expect(place.placeKeysKept()).toMatchObject({ slugs: 0, picks: 0 });
    expect(place.placeKeyOrphans()).toBe(0);
    place.resetSlugKeys();
    expect(place.placeKeysKept()).toEqual({ slugs: 0, picks: 0, bytes: 0 });
  });
});
