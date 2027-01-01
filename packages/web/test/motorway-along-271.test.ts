/**
 * The motorway page's cards from viafrei-api 2.7.1's `listMotorwayAlong` (messages, bridges, detours, border crossings,
 * lorry networks, cameras), an exit page's two directions from `getMotorwayExit`, and the place page's zone entry texts
 * from `getDrivingRules`' `ZoneCity`: each part in today's words, and each outcome (`unavailable`, `timeout`,
 * `withheld`, `empty`) as today's card says it. Rows are the contract's examples or SYNTHETIC ones.
 */
import { describe, expect, it } from "vitest";
import { all, classesIn, first, text } from "@viafrei/design/testing";
import { createApiCache } from "../src/api/cache.js";
import type { BlockRead } from "../src/blocks/common.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { sweepEntries } from "../e2e/entry-sweep.js";
import { resolveMapApps } from "../src/blocks/map-app.js";
import { lorryKindOf, lorryWhatHtml } from "../src/blocks/lorry-words.js";
import { alongCards } from "../src/features/motorway/along.js";
import { bordersCard } from "../src/features/motorway/borders.js";
import { bridgesCard } from "../src/features/motorway/bridges.js";
import { camerasCard } from "../src/features/motorway/cameras.js";
import { detoursCard } from "../src/features/motorway/detours.js";
import { exitWaysHtml } from "../src/features/motorway/exit-ways.js";
import { lorryCard } from "../src/features/motorway/lorry.js";
import { coverageHtml, messagesCard } from "../src/features/motorway/messages.js";
import { ALONG_OF_CARDS, ALONG_OF_HEAD, fetchMotorwayPageFromApi, fetchMotorwayPageStreamed } from "../src/features/motorway/read.js";
import { renderPlaceCards } from "../src/features/place/set.js";
import type { PlaceCardReads } from "../src/features/place/reads.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
import { API_BASE, createApiMock, exampleOf, opById, problem, snapshotOf } from "./api-mock.js";

type Envelope = { data: Record<string, unknown>; meta: BlockRead["meta"] };
const NOW = new Date("2026-03-30T08:00:00Z");
const blockOf = (e: { data: unknown; meta: BlockRead["meta"] }, stale = false): BlockRead => ({ data: e.data, meta: { ...e.meta, notesByFamily: {} }, heldMs: 0, stale });
const along = (name: string, data: Record<string, unknown> = {}): BlockRead => {
  const e = exampleOf<Envelope>("listMotorwayAlong", name);
  return blockOf({ ...e, data: { ...e.data, ...data } });
};
const J1 = { id: "58:1:1001", number: "1", name: "Sausneskamp", kind: "junction", state: "05", lat: 50.84, lon: 12.27 };
const J2 = { id: "58:1:1002", number: "2", name: "Scheirlauckingen", kind: "junction", state: "05", lat: 51.7, lon: 10.29 };
const ORDER = new Map([
  [J1.id, 0],
  [J2.id, 1],
]);

describe("the messages card (listMotorwayAlong messages)", () => {
  it("lists each message: what, where linked to its route row, when, the German wording on the German page only, the police sight", () => {
    const r = along("messages");
    const de = messagesCard("de", "A101", r, NOW);
    expect(all(de, "li").map((e) => e.attrs["id"])).toEqual(["mw-m0", "mw-m1"]);
    expect(text(first(de, "#mw-m0 .entry__what strong") ?? { text: "" })).toBe(BLOCKS_COPY.de.mw.messages.kinds.accident);
    expect(all(de, "#mw-m0 .entry__where a").map((e) => e.attrs["href"])).toEqual(["#mw-j-58-1-1001"]);
    expect(first(de, "#mw-m0 .entry__when")).not.toBeNull();
    expect(text(first(de, "#mw-m1 q") ?? { text: "" })).toBe("A101 Richtung Süd — Gegenstände auf der Fahrbahn");
    const lands = BLOCKS_COPY.de.entries.lands as Readonly<Record<string, string>>;
    expect(de).toContain(fill(BLOCKS_COPY.de.mw.messages.coverage, { held: [lands["07"], lands["10"], lands["06"]].join(", ") }));
    expect(de).toContain(fill(BLOCKS_COPY.de.mw.messages.coverageMissing, { missing: lands["08"] ?? "" }));
    const en = messagesCard("en", "A101", r, NOW);
    expect(first(en, "q")).toBeNull();
    expect(en).toContain(BLOCKS_COPY.en.mw.messages.wordingGerman);
  });

  it("a placed message carries its map links on its source line, as every entry does (#1061's sweep); one without a point has none", () => {
    const base = (exampleOf<Envelope>("listMotorwayAlong", "messages").data["messages"] as { items: Record<string, unknown>[] }).items[0] ?? {};
    const card = (item: Record<string, unknown>) => messagesCard("de", "A101", along("messages", { messages: { outcome: "ok", items: [item], detours: [], policeSight: [], toldByLand: 0, truncated: false } }), NOW);
    // as a page serves it: the map-app slot resolved to the platform's link (the middleware, `resolveMapApps`)
    const placed = resolveMapApps(card({ ...base, location: { lat: 52.5, lon: 13.4 } }), "other");
    expect(all(placed, "#mw-m0 .entry__where a")).toHaveLength(1);
    expect(sweepEntries(placed).placedNoMap).toEqual([]);
    expect(all(placed, "#mw-m0 .entry__src a").map((a) => a.attrs["href"] ?? "")).toEqual([expect.stringContaining("openstreetmap.org/?mlat=52.50000&mlon=13.40000"), expect.stringContaining("google.com/maps/search/?api=1&query=52.50000%2C13.40000")]);
    expect(all(placed, "#mw-m0 .entry__what a")).toEqual([]);
    expect(text(first(placed, "#mw-m0 .entry__src") ?? { text: "" })).toMatch(/^Karte · Google Maps$/u);
    const bare = card({ ...base, location: null });
    expect(first(bare, "#mw-m0 .entry__src")).toBeNull();
  });

  it("lists every row it counts (no cap, prod 2026-12-15), says the relayed, the truncated, the delay, both directions, the folded copies and who else told it", () => {
    const base = (exampleOf<Envelope>("listMotorwayAlong", "messages").data["messages"] as { items: Record<string, unknown>[] }).items[0] ?? {};
    const many = Array.from({ length: 42 }, (_, k) => ({ ...base, ...(k === 0 ? { delaySeconds: 600, bothDirections: true, copies: 3, since: null, junction: null, location: null, creditedFamilies: ["traffic_sh", "police_x", "bast_lcl", "other_family"], authorFamily: "police_x", detail: null } : {}) }));
    const r = along("messages", { messages: { outcome: "ok", items: many, detours: [], policeSight: [], toldByLand: 2, truncated: true } });
    const html = messagesCard("en", "A101", r, NOW);
    const c = BLOCKS_COPY.en.mw.messages;
    expect(all(html, "li")).toHaveLength(42);
    expect(/<data class="mwk__n" value="(\d+)"/u.exec(html)?.[1]).toBe("42");
    expect(html).not.toContain("more messages — they count");
    expect(html).toContain(fill(c.toldByLand, { n: 2 }));
    expect(html).toContain(c.truncated);
    expect(html).toContain(c.coverageNone);
    const row = text(first(html, "#mw-m0") ?? { text: "" });
    expect(row).toContain(fill(c.delay, { m: 10 }));
    expect(row).toContain(c.both);
    expect(row).toContain("3 identical");
    expect(first(html, "#mw-m0 .entry__where")).toBeNull();
    expect(first(html, "#mw-m0 .entry__when")).toBeNull();
    // a family the answer credits no line to is named by its family, as today's `sourceTitle` falls back to the id
    expect(row).toContain(fill(c.alsoBy, { list: "other_family" }));
  });

  it("an unknown kind is a message; none says so; a part that failed says it could not be read; a withheld or absent part has no card", () => {
    const base = (exampleOf<Envelope>("listMotorwayAlong", "messages").data["messages"] as { items: Record<string, unknown>[] }).items[0] ?? {};
    const odd = messagesCard("de", "A101", along("messages", { messages: { outcome: "ok", items: [{ ...base, kind: "spaceship" }], detours: [], policeSight: [], toldByLand: 0, truncated: false } }), NOW);
    expect(text(first(odd, "#mw-m0 strong") ?? { text: "" })).toBe(BLOCKS_COPY.de.mw.messages.kinds.other);
    const none = messagesCard("de", "A101", along("messages", { messages: { outcome: "empty", items: [], detours: [], policeSight: [], toldByLand: 0, truncated: false } }), NOW);
    expect(none).toContain(fill(BLOCKS_COPY.de.mw.messages.none, { road: "A101" }));
    for (const outcome of ["unavailable", "timeout"]) expect(messagesCard("de", "A101", along("messages", { messages: { outcome, items: [], detours: [], policeSight: [], toldByLand: 0, truncated: false } }), NOW)).toContain(BLOCKS_COPY.de.mw.messages.error);
    expect(messagesCard("de", "A101", along("messages", { messages: { outcome: "withheld" } }), NOW)).toBe("");
    expect(messagesCard("de", "A101", along("messages", { messages: null }), NOW)).toBe("");
    expect(messagesCard("de", "A101", undefined, NOW)).toBe("");
    expect(messagesCard("de", "A101", null, NOW)).toContain(BLOCKS_COPY.de.mw.messages.error);
    expect(messagesCard("de", "A101", blockOf({ data: [], meta: along("messages").meta }), NOW)).toBe("");
  });

  it("the coverage line names only the Länder it knows", () => {
    expect(coverageHtml("de", [{ land: "05", sight: "fresh" }, { land: "99", sight: "stale" }, { land: 5, sight: "missing" }])).toBe(`<p class="motorway__note">${fill(BLOCKS_COPY.de.mw.messages.coverage, { held: "Nordrhein-Westfalen" })}</p>`);
  });
});

describe("the bridges, detours and border crossings cards", () => {
  it("bridges: name, closed or restricted, the Landesbetrieb's words on the German page, the coverage note; none: the note alone", () => {
    const r = along("messages");
    const de = bridgesCard("de", r, NOW);
    expect(text(first(de, "#mw-b0") ?? { text: "" })).toContain(`${BLOCKS_COPY.de.mw.bridges.closed}`);
    expect(text(first(de, "#mw-b0 q") ?? { text: "" })).toBe("Sperrung für Fahrzeuge über 7,5 t");
    expect(first(bridgesCard("en", r, NOW), "q")).toBeNull();
    const restricted = bridgesCard("en", along("messages", { bridges: { outcome: "ok", items: [{ name: "Brücke", state: "restricted", text: null, location: null, junction: null, sourceFamily: "bridges_sh" }] } }), NOW);
    expect(restricted).toContain(BLOCKS_COPY.en.mw.bridges.restricted);
    const none = bridgesCard("en", along("messages", { bridges: { outcome: "empty", items: [] } }), NOW);
    expect(none).toContain(BLOCKS_COPY.en.mw.bridges.coverage);
    expect(first(none, "ul")).toBeNull();
    expect(bridgesCard("en", along("messages", { bridges: { outcome: "timeout" } }), NOW)).toContain(BLOCKS_COPY.en.mw.cards.unread);
  });

  it("detours: the Land's signed detours, the standing ones (every one, its ends linked), Hamburg's nearby, the notes", () => {
    const signed = { sourceFamily: "nrw_detours", title: "Umleitung U 3", place: "Abschnitt Nord", via: "B 1", vehiclesOnly: true, location: { lat: 51, lon: 7 }, junction: null };
    const standing = (k: number) => ({ sourceFamily: "bw_bedarfsumleitungen", uNumber: `U ${String(k)}`, direction: k === 0 ? "Süd" : null, extra: null, fromNumber: "1", from: "Sausneskamp", toNumber: "2", to: "Scheirlauckingen", route: null, versionDate: null, fromJunction: k === 0 ? J1 : null, toJunction: null, junction: null });
    const ctx = exampleOf<Envelope>("listMotorwayAlong", "context").data["detours"] as Record<string, unknown>;
    const r = along("context", {
      messages: { outcome: "ok", items: [], detours: [signed, { ...signed, via: null, vehiclesOnly: false, title: null, place: null, location: null }], policeSight: [], toldByLand: 0, truncated: false },
      detours: { ...ctx, standing: [...Array.from({ length: 9 }, (_, k) => standing(k)), { ...standing(99), from: null, fromNumber: null }] },
    });
    const de = detoursCard("de", r, r, NOW);
    const d = BLOCKS_COPY.de.mw.detours;
    expect(de).toContain(d.signage);
    expect(de).toContain(d.coverage);
    const lis = all(de, "ul.motorway__list li").map((e) => text(e));
    expect(lis[0]).toContain(fill(d.via, { via: "B 1" }));
    expect(lis[0]).toContain(d.vehicles);
    expect(lis[0]).toContain("„Umleitung U 3 — Abschnitt Nord“".slice(1, -1));
    expect(lis[1]).toBe(d.signed);
    expect(lis[2]).toContain(fill(d.between, { a: "1 Sausneskamp", b: "2 Scheirlauckingen" }));
    expect(lis[2]).toContain("Süd");
    // every standing detour (nine and the one without a start) beside the two signed: twelve rows, and the count adds Hamburg's two nearby
    expect(lis).toHaveLength(2 + 10);
    expect(/<data class="mwk__n" value="(\d+)"/u.exec(de)?.[1]).toBe(String(all(de, "li").length));
    expect(all(de, ".motorway__list a.mw-in").map((e) => e.attrs["href"])).toContain("#mw-j-58-1-1001");
    // no line counts detours it does not list (the retired `moreBw`, "{n} weitere Bedarfsumleitungen")
    expect(de).not.toContain("weitere Bedarfsumleitungen");
    expect(de).toContain(d.hhHead);
    expect(text(first(de.slice(de.indexOf('<p class="pcard__subhead">')), "li") ?? { text: "" })).toContain("U 7");
    expect(first(detoursCard("en", r, r, NOW), ".motorway__list q")).toBeNull();
    const withStreet = detoursCard("de", along("context", { detours: { ...ctx, items: [{ ...(ctx["items"] as Record<string, unknown>[])[0], detail: "Hafenstraße" }], standing: [] } }), null, NOW);
    expect(text(first(withStreet.slice(withStreet.indexOf('<p class="pcard__subhead">')), "li") ?? { text: "" })).toContain(fill(d.nearest, { street: "Hafenstraße" }));
    const none = detoursCard("de", along("context", { messages: null, detours: { outcome: "empty", items: [], standing: [] } }), null, NOW);
    expect(none).toContain(d.coverage);
    expect(none).not.toContain(d.signage);
    expect(detoursCard("de", along("context", { detours: { outcome: "withheld" } }), null, NOW)).toBe("");
  });

  it("the detours the Land messages sign come with the messages' answer: credited and dated as it is; no figure while it did not come", () => {
    const quiet = { detours: { outcome: "empty", items: [], standing: [] }, messages: null };
    const own = along("context", quiet);
    const police = { family: "police_x", text: "Polizei Musterland", publisher: "P", licence: "L", licenceUrl: null, sourceUrl: null, shareAlike: false } as unknown as BlockRead["meta"]["attribution"][number];
    const base = along("messages");
    const told = (detours: unknown[], stale = false): BlockRead => ({ ...base, stale, data: { messages: { outcome: "ok", items: [], detours } }, meta: { ...base.meta, attribution: [police], freshness: [], warnings: [] } });
    const signed = detoursCard("de", own, told([{ via: "U 12", sourceFamily: "police_x" }]), NOW);
    expect(signed).toContain("Polizei Musterland");
    expect(signed).not.toContain("fresh--stale");
    expect(detoursCard("de", own, told([{ via: "U 12", sourceFamily: "police_x" }], true), NOW)).toContain("fresh--stale");
    const figure = (html: string): string | null => /<data class="mwk__n" value="(\d+)"/u.exec(html)?.[1] ?? null;
    expect(figure(signed)).toBe("1");
    expect(figure(detoursCard("de", own, told([]), NOW))).toBe("0");
    expect(figure(detoursCard("de", own, null, NOW))).toBeNull();
    expect(figure(detoursCard("de", own, told([], true), NOW))).toBeNull();
    // of two answers one row came: it is listed, that the other did not come is said, and one row is no figure of all
    const half = detoursCard("de", null, told([{ via: "U 12", sourceFamily: "police_x" }]), NOW);
    expect([half.includes("U 12"), half.includes(BLOCKS_COPY.de.mw.cards.unread), figure(half)]).toEqual([true, true, null]);
    const other = detoursCard("de", along("context", { messages: null }), null, NOW);
    expect([other.includes('<li>'), other.includes(BLOCKS_COPY.de.mw.cards.unread), figure(other)]).toEqual([true, true, null]);
  });

  it("border crossings: listed with their distance, a ferry so named; a border Land with none keeps the note; elsewhere no card", () => {
    const ctx = exampleOf<Envelope>("listMotorwayAlong", "context").data["borders"] as { items: Record<string, unknown>[] };
    const html = bordersCard("en", along("context"), NOW);
    expect(text(first(html, "li") ?? { text: "" })).toContain("Grenzübergang Nord · 100 m");
    expect(html).toContain(BLOCKS_COPY.en.mw.borders.coverage);
    const ferry = bordersCard("en", along("context", { borders: { outcome: "ok", borderLand: true, items: [{ ...ctx.items[0], variant: "ferry", location: null, distanceM: null }] } }), NOW);
    expect(ferry).toContain(`(${BLOCKS_COPY.en.mw.borders.ferry})`);
    const land = bordersCard("en", along("context", { borders: { outcome: "empty", borderLand: true, items: [] } }), NOW);
    expect(land).toContain(BLOCKS_COPY.en.mw.borders.coverage);
    expect(bordersCard("en", along("context", { borders: { outcome: "empty", borderLand: false, items: [] } }), NOW)).toBe("");
  });
});

describe("the lorry networks card", () => {
  it("per publisher its counts, then the rows in the road's order with where, what, when and who; the note, credits and ODbL offer", () => {
    const html = lorryCard("de", along("lorry"), ORDER, NOW);
    const l = BLOCKS_COPY.de.mw.lorry;
    expect(html).toContain(l.lead);
    expect(text(first(html, ".motorway__list li") ?? { text: "" })).toBe(fill(l.restrictions, { who: "NRW.Mobidrom (SEVAS)", n: "1", kinds: `${l.kind.max_height} 1` }));
    expect(all(html, ".motorway__list li").map((e) => text(e))).toContain(fill(l.priority, { who: "ivm Frankfurt RheinMain", n: "1", routes: "1" }));
    const rows = all(html, ".entry");
    expect(rows).toHaveLength(3);
    expect(text(rows[0] ?? { text: "" })).toContain("Durchfahrtshöhe 3,8 m");
    expect(text(rows[0] ?? { text: "" })).toContain("Brückenweg, Sausneskamp");
    expect(text(rows[0] ?? { text: "" })).toContain("Mo-Fr 6-22 h");
    expect(text(rows[0] ?? { text: "" })).toContain("„Anlieger frei“");
    expect(text(rows[1] ?? { text: "" })).toContain(l.priorityPlain);
    expect(html).toContain(l.note);
    expect(html).toContain("SEVAS (NRW.Mobidrom)");
    expect(all(html, ".tile__licence a").map((e) => e.attrs["href"])).toEqual(["/impressum"]);
    expect(text(first(lorryCard("en", along("lorry"), ORDER, NOW), ".entry") ?? { text: "" })).not.toContain("Mo-Fr");
  });

  it("counts what it leaves out and what it cannot place, one database's offer alone; a failed read says so; none or withheld: no card", () => {
    const lorry = exampleOf<Envelope>("listMotorwayAlong", "lorry").data["lorryNetwork"] as { blocks: Record<string, unknown>[] };
    const one = { ...lorry.blocks[0], itemsLeftOut: 4, sectionsLeftOut: 2, unplaced: 1, restrictions: 0, prioritySegments: 0, odblDatabases: ["SEVAS (NRW.Mobidrom)"] };
    const html = lorryCard("en", along("lorry", { lorryNetwork: { outcome: "ok", blocks: [one], note: "", odblOffer: null } }), new Map(), NOW);
    const l = BLOCKS_COPY.en.mw.lorry;
    expect(all(html, ".motorway__list li").map((e) => text(e))).toEqual([fill(l.cut, { who: "NRW.Mobidrom (SEVAS)", rest: `${fill(l.cutItems, { n: "4" })}, ${fill(l.cutSections, { n: "2" })}` })]);
    expect(all(html, ".entry")).toHaveLength(0);
    expect(all(html, "p.pcard__note.entry__footnote")).toHaveLength(1);
    expect(html).toContain(fill(l.odblOffer, { db: "SEVAS (NRW.Mobidrom)", link: "" }).slice(0, 30));
    for (const outcome of ["unavailable", "timeout"]) expect(lorryCard("en", along("lorry", { lorryNetwork: { outcome } }), ORDER, NOW)).toContain(l.error);
    expect(lorryCard("en", along("lorry", { lorryNetwork: { outcome: "empty", blocks: [], note: "", odblOffer: null } }), ORDER, NOW)).toBe("");
    expect(lorryCard("en", along("lorry", { lorryNetwork: { outcome: "withheld" } }), ORDER, NOW)).toBe("");
  });

  it("the restriction's words: each kind, a ban over a weight with its sign, a limit without a figure, an unknown kind and its sign", () => {
    const l = BLOCKS_COPY.en.mw.lorry;
    const row = (o: Record<string, unknown>) => lorryWhatHtml("en", { kind: "height", value: null, unit: null, sign: null, additionalSigns: [], ...o });
    expect(["height", "weight", "width", "length", "axle_load", "ban", "hazmat", "max_height", "cycle_street", "spaceship"].map(lorryKindOf)).toEqual(["max_height", "max_weight", "max_width", "max_length", "max_axle_load", "hgv_ban", "hazmat_ban", "max_height", "cycle_street", "other"]);
    expect(row({ kind: "ban", value: 7.5, unit: "t", sign: "253" })).toBe(`${fill(l.hgvOver, { kind: l.kind.hgv_ban, v: "7.5 t" })} (${fill(l.signNo, { sign: "253" })})`);
    expect(row({ kind: "ban", value: 7.5, unit: "t", sign: "x" })).toBe(fill(l.hgvOver, { kind: l.kind.hgv_ban, v: "7.5 t" }));
    expect(row({ kind: "ban" })).toBe(`${l.kind.hgv_ban} (${l.banScopeNotStated})`);
    expect(row({})).toBe(`${l.kind.max_height} (${l.notStated})`);
    expect(row({ kind: "cycle_street" })).toBe(l.kind.cycle_street);
    expect(row({ kind: "spaceship", sign: "1010" })).toBe(`${l.kind.other} 1010`);
    expect(row({ kind: "spaceship" })).toBe(l.kind.other);
  });
});

describe("the cameras card", () => {
  it("each camera at its junction, linked to its route row; the portal and the caveat; none: no card", () => {
    const html = camerasCard("de", along("example"), NOW);
    expect(all(html, "li").map((e) => e.attrs["id"])).toEqual(["mw-cam0", "mw-cam1"]);
    expect(all(html, "#mw-cam0 a.mw-in").map((e) => e.attrs["href"])).toEqual(["#mw-j-58-1-1001"]);
    expect(html).toContain(BLOCKS_COPY.de.mw.cameras.viewOn);
    expect(html).toContain('href="https://geoportal-hamburg.de/verkehrsportal/"');
    const plain = camerasCard("de", along("example", { webcams: { outcome: "ok", viewOn: null, items: [{ id: "c", label: "Kamera", junction: null, location: null }] } }), NOW);
    expect(plain).toContain(BLOCKS_COPY.de.mw.parking.along);
    expect(all(plain, "li a")).toEqual([]);
    expect(plain).not.toContain("verkehrsportal");
    expect(camerasCard("de", along("example", { webcams: { outcome: "empty", items: [] } }), NOW)).toBe("");
    expect(camerasCard("de", along("context"), NOW)).toBe("");
  });

  it("alongCards gives every card of the answer at once", () => {
    const msg = exampleOf<Envelope>("listMotorwayAlong", "messages").data;
    const ctx = exampleOf<Envelope>("listMotorwayAlong", "context").data;
    const lorry = exampleOf<Envelope>("listMotorwayAlong", "lorry").data;
    const c = alongCards("de", "A101", along("messages"), along("example", { bridges: msg["bridges"], detours: ctx["detours"], borders: ctx["borders"], lorryNetwork: lorry["lorryNetwork"] }), ORDER, NOW);
    expect(c.messages.map((x) => /id="mwk-([a-z]+)"/u.exec(x)?.[1] ?? "")).toEqual(["messages", "bridges", "detours", "borders"]);
    expect(c.lorry).toContain('id="mwk-lorry"');
    expect(c.cameras).toContain('id="mwk-cameras"');
  });
});

describe("an exit page's two directions (getMotorwayExit)", () => {
  const exit = (data: Record<string, unknown> = {}): BlockRead => {
    const e = exampleOf<Envelope>("getMotorwayExit");
    return blockOf({ ...e, data: { ...e.data, ...data } });
  };
  it("both carriageways, headed by where they run, each event where it lies, nothing within reach, no stop ahead", () => {
    const html = exitWaysHtml("de", exit());
    const c = BLOCKS_COPY.de.mw.exitWays;
    expect(first(html, "h2")?.attrs["id"]).toBe("exit-ways-h");
    expect(text(first(html, "h2") ?? { text: "" })).toBe(fill(c.head, { d: "10 km" }));
    expect(all(html, "h3").map((e) => text(e))).toEqual([fill(c.towards, { to: "Berlin-Spandau" }), fill(c.towards, { to: "Dreieck Havelland" })]);
    expect(text(first(html, ".exitways__way--pos .exitways__none") ?? { text: "" })).toBe(fill(c.nothing, { d: "10 km" }));
    expect(all(html, ".exitways__way--neg .exitways__pos").map((e) => text(e))).toEqual([fill(c.before, { d: "1,6 km" }), fill(c.before, { d: "2,3 km" })]);
    expect(text(first(html, ".exitways__way--neg .exitways__item--jam strong") ?? { text: "" })).toBe(BLOCKS_COPY.de.mw.messages.kinds.jam);
    expect(all(html, ".exitways__next").map((e) => text(e))).toEqual([fill(c.noStop, { d: "100 km" }), fill(c.noStop, { d: "100 km" })]);
  });

  it("the rest behind a link, at and after the junction, the next stop of each kind, unnamed ends; unread says so, and so does no answer", () => {
    const s = (k: number, aheadM: number) => ({ id: `s${String(k)}`, copies: [], kind: k === 0 ? "roadworks" : "warning", title: k === 0 ? null : "Gefahr", blocked: false, aheadM, distanceM: Math.abs(aheadM), at: { lat: 52, lon: 13 }, nearExitId: null });
    const stop = (kind: string, aheadM: number, name: string | null) => ({ kind, name, aheadM, distanceM: aheadM, at: { lat: 52, lon: 13 }, id: "x", maxPowerKw: null, sourceFamily: "f" });
    const ways = [
      { direction: "pos", towards: null, situations: [s(0, 0), s(1, 1200), s(2, -300), s(3, 5000)], next: stop("service", 0, "Rasthof Nord") },
      { direction: "neg", towards: null, situations: [], next: stop("charging", 4200, null) },
    ];
    const html = exitWaysHtml("en", exit({ ways }));
    const c = BLOCKS_COPY.en.mw.exitWays;
    expect(all(html, "h3").map((e) => text(e))).toEqual(["→", "←"]);
    expect(all(html, ".exitways__pos").map((e) => text(e))).toEqual([c.atJunction, fill(c.after, { d: "1.2 km" }), fill(c.before, { d: "300 m" })]);
    expect(all(html, ".exitways__more a").map((e) => [e.attrs["href"], text(e)])).toEqual([["#motorway-now-t", "+1"]]);
    expect(all(html, ".exitways__next").map((e) => text(e))).toEqual([`${c.nextStop}: ${c.service} · Rasthof Nord · ${c.atJunction} · Map`, `${c.nextStop}: ${c.charging} · 4.2 km · Map`]);
    expect(exitWaysHtml("en", exit({ ways: [{ ...ways[1], next: stop("parking", 10, "P") }] }))).toContain(c.parking);
    expect(exitWaysHtml("en", null)).toContain(c.unread);
    const unread = exitWaysHtml("en", exit({ live: "unread", ways }));
    expect(unread).toContain(c.unread);
    expect(first(unread, ".exitways__list")).toBeNull();
    expect(exitWaysHtml("en", exit({ ways: [] }))).toBe("");
    expect(exitWaysHtml("en", blockOf({ data: [], meta: exit().meta }))).toBe("");
  });
});

describe("the page asks each part of the along answer and the exit once, within today's budget", () => {
  const conditions = (): Envelope => structuredClone(snapshotOf<Envelope>("getMotorwayConditions") as Envelope);
  const motorways = () => ({ data: [{ road: "A3", name: "A3", exits: [J1, J2] }], meta: conditions().meta });
  const ok = (body: unknown) => ({ status: 200, body });
  it("a road page: the along answer's messages for the head and its other parts for the cards, no exit read; an exit page: one exit read for the junction the segment names; an unknown segment none", async () => {
    for (const [segment, exits] of [
      [undefined, 0],
      ["exit-1-sausneskamp", 1],
      ["exit-9-nirgendwo", 0],
    ] as const) {
      const m = createApiMock({ respond: { listMotorways: () => ok(motorways()), getMotorwayConditions: () => ok(conditions()) } });
      const cache = createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} });
      const r = await fetchMotorwayPageFromApi("de", "A3", cache, segment === undefined ? {} : { segment, verdict: { road: "A3", slug: segment } }, () => NOW);
      const parts = m.calls.filter((c) => c.operationId === "listMotorwayAlong").map((c) => c.url.searchParams.get("needs"));
      expect(parts.sort(), String(segment)).toEqual([ALONG_OF_CARDS, ALONG_OF_HEAD].sort());
      // together every part the contract has, each once
      expect(parts.flatMap((p) => p!.split(",")).sort()).toEqual([...opById("listMotorwayAlong").enums["needs"]!.values].sort());
      expect(m.calls.filter((c) => c.operationId === "getMotorwayExit").map((c) => decodeURIComponent(c.url.pathname)), String(segment)).toEqual(exits === 1 ? ["/v1/motorways/A3/exits/58:1:1001"] : []);
      // 11 before 2.7.1 (the towns were not asked), 14 then: the towns, the along answer and the lorry ban outlook; one more since the along answer is read in two; a road
      // page's map adds the national Großstädte (`getMapTowns`, 0.11.7's map context), one key every road shares (below);
      // an exit page asks no hours, no lorry ban (the road page's alone) and no national towns, and its exit read when the segment
      // names a junction
      // names a junction; the conditions are one read (web 0.12.11: the page reads one page, the cards link the rest)
      expect(m.calls.length, String(segment)).toBe(segment === undefined ? 16 : 13 + exits);
      if (segment === undefined) {
        // the map's towns are one read for every road: a second road on the same cache asks none
        await fetchMotorwayPageFromApi("de", "A7", cache, {}, () => NOW);
        expect(m.calls.filter((c) => c.operationId === "getMapTowns")).toHaveLength(1);
      }
      if (exits === 1 && r.kind === "page") {
        expect(r.html).toContain('id="exit-ways"');
        expect([...classesIn(r.html)].filter((c) => c.startsWith("topitems"))).toEqual([]);
      }
    }
  });
});

describe("the head and the along answer", () => {
  it("waits for the messages alone: the bridges, borders, detours, lorry networks and cameras come with their cards", async () => {
    const conditions = snapshotOf<Envelope>("getMotorwayConditions")!;
    const m = createApiMock({ respond: { listMotorways: () => ({ status: 200, body: { data: [{ road: "A3", name: "A3", exits: [J1, J2] }], meta: conditions.meta } }) } });
    let answerCards = (): void => undefined;
    const cards = new Promise<void>((done) => (answerCards = done));
    const slow = async (raw: string, init: Parameters<typeof m.fetch>[1]) => {
      const url = new URL(raw);
      if (url.pathname.endsWith("/along") && url.searchParams.get("needs") !== ALONG_OF_HEAD) await cards;
      return m.fetch(raw, init);
    };
    const a = await fetchMotorwayPageStreamed("de", "A3", createApiCache({ baseUrl: API_BASE, fetchImpl: slow, env: {} }), {}, () => NOW);
    expect(a.kind).toBe("stream");
    if (a.kind !== "stream") return;
    expect(a.head.html).not.toContain('id="mwk-borders"');
    answerCards();
    const whole = await a.page;
    expect(whole.html).toContain('id="mwk-borders"');
    const status = (html: string): string | undefined => /id="road-status">[\s\S]*?<\/p>/u.exec(html)?.[0];
    expect(status(whole.html)).toBe(status(a.head.html));
  });
});

describe("a part of the along answer that was asked and did not come is said on the page", () => {
  const RESTS = ["bridges", "borders", "cameras", "lorry", "detours"];
  const conditions = snapshotOf<Envelope>("getMotorwayConditions")!;
  const pageOf = async (lang: Lang, fails: (needs: string) => boolean, segment?: string): Promise<string> => {
    const example = exampleOf<Envelope>("listMotorwayAlong", "messages");
    const messages = { ...(example.data["messages"] as Record<string, unknown>), detours: [{ via: "U 12", sourceFamily: "police_x", location: null }] };
    const m = createApiMock({
      respond: {
        listMotorways: () => ({ status: 200, body: { data: [{ road: "A3", name: "A3", exits: [J1, J2] }], meta: conditions.meta } }),
        listMotorwayAlong: (url) => (fails(url.searchParams.get("needs") ?? "") ? problem(503, "unavailable") : { status: 200, body: { ...example, data: { ...exampleOf<Envelope>("listMotorwayAlong", "context").data, messages } } }),
      },
    });
    const r = await fetchMotorwayPageFromApi(lang, "A3", createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), segment === undefined ? {} : { segment, verdict: { road: "A3", slug: segment } }, () => NOW);
    if (r.kind !== "page") throw new Error(r.kind);
    return r.html;
  };
  const said = (html: string, kind: string, words: string): boolean => all(html, `#mwk-${kind} p.motorway__error`).some((p) => text(p) === words);

  it.each([undefined, "exit-1-sausneskamp"])("the cards' parts: each of the five cards says so, and the detours the messages sign are listed (%s)", async (segment) => {
    for (const lang of ["de", "ru"] as const) {
      const html = await pageOf(lang, (needs) => needs !== ALONG_OF_HEAD, segment);
      const { cards, lorry } = BLOCKS_COPY[lang].mw;
      for (const kind of RESTS) expect(said(html, kind, kind === "lorry" ? lorry.error : cards.unread), `${lang} ${kind}`).toBe(true);
      expect(text(first(html, "#mwk-detours")!), lang).toContain("U 12");
      expect(first(html, "#mwk-detours data.mwk__n"), lang).toBeNull();
      expect(first(html, "#mwk-messages"), lang).not.toBeNull();
      expect(said(html, "messages", BLOCKS_COPY[lang].mw.messages.error), lang).toBe(false);
    }
  });
  it("the messages: their card says so, the others stand as they came", async () => {
    const html = await pageOf("de", (needs) => needs === ALONG_OF_HEAD);
    expect(said(html, "messages", BLOCKS_COPY.de.mw.messages.error)).toBe(true);
    expect(said(html, "borders", BLOCKS_COPY.de.mw.cards.unread)).toBe(false);
    expect(first(html, "#mwk-borders li")).not.toBeNull();
    // its list may lack a detour the messages sign
    expect(said(html, "detours", BLOCKS_COPY.de.mw.cards.unread)).toBe(true);
    expect(first(html, "#mwk-detours data.mwk__n")).toBeNull();
  });
  it("both: all six say so; none did not come: nobody does", async () => {
    const none = await pageOf("de", () => true);
    for (const kind of [...RESTS, "messages"]) expect(all(none, `#mwk-${kind} p.motorway__error`), kind).toHaveLength(1);
    const every = await pageOf("de", () => false);
    for (const kind of [...RESTS, "messages"]) expect(all(every, `#mwk-${kind} p.motorway__error`), kind).toHaveLength(0);
  });
});

describe("the place page's zone entry from 2.7.1's ZoneCity texts", () => {
  const blockOfRules = (zoneCity: Record<string, unknown>): BlockRead => {
    const e = exampleOf<Envelope>("getDrivingRules", "lez-ags");
    return blockOf({ ...e, data: { ...e.data, topic: "lez", zones: [], zoneVerdict: { kind: "unknown", zone: null, transfer: null, exemptRoad: null, distanceM: null, plaque: null, liftedOn: null, dataDate: null, boundaryReadAt: null }, zoneCity } });
  };
  const none: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };
  const zoneOf = (lang: Lang, zone: BlockRead): string => /<aside class="place__rules"[\s\S]*?<\/aside>/u.exec(renderPlaceCards(lang, { ...none, zone }, { label: "Köln", slug: null, now: NOW, town: "Köln", pageSlug: "koeln" }))?.[0] ?? "";
  const notes = (h: string): string[] => all(h, "p.pcard__note").map((p) => text(p));
  const CITY = { name: "Köln", zone: "Umweltzone Köln: das Stadtgebiet innerhalb der Ringe.", plakette: "green", covered: true, excluded: false, excludedText: null, liftedOn: null, reviewedOn: "2026-10-22", source: "Umweltbundesamt, Liste der Umweltzonen", sourceUrl: "https://example.test", unconfirmed: null, unconfirmedNote: null };

  it("German and English print the whole sentence: name, zone, the plaque on its signs or the excluded text, the source and its open doubt", () => {
    expect(notes(zoneOf("de", blockOfRules(CITY)))[0]).toBe(`Köln: ${CITY.zone} ${BLOCKS_COPY.de.place.zone.sign} (${CITY.source})`);
    const doubt = { ...CITY, unconfirmed: "the exact edge", unconfirmedNote: "not confirmed: the exact edge — check the source" };
    expect(notes(zoneOf("en", blockOfRules(doubt)))[0]).toBe(`Köln: ${CITY.zone} ${BLOCKS_COPY.en.place.zone.sign} (${CITY.source}; ${doubt.unconfirmedNote})`);
    const excluded = { ...CITY, plakette: null, covered: false, excluded: true, zone: "Umweltzone.", excludedText: "Its data is under a closed licence." };
    expect(notes(zoneOf("en", blockOfRules(excluded)))[0]).toBe(`Köln: Umweltzone. Its data is under a closed licence. (${CITY.source})`);
    const lifted = { ...CITY, plakette: null, zone: "Lifted on 22.02.2024." };
    expect(notes(zoneOf("en", blockOfRules(lifted)))[0]).toBe(`Köln: Lifted on 22.02.2024. (${CITY.source})`);
    // no description carried: the plain sentence speaks
    expect(notes(zoneOf("de", blockOfRules({ ...CITY, zone: null })))[0]).toBe(`${fill(BLOCKS_COPY.de.place.zone.named, { name: "Köln" })} ${BLOCKS_COPY.de.place.zone.sign} ${fill(BLOCKS_COPY.de.place.zone.source, { s: CITY.source })}`);
  });

  it.each(LIVE_LANGS)("the whole sentence in %s: name, zone, the plaque on its signs in the page's words, the source; then who may enter", (lang) => {
    const z = BLOCKS_COPY[lang].place.zone;
    expect(notes(zoneOf(lang, blockOfRules(CITY))).slice(0, 2)).toEqual([`Köln: ${CITY.zone} ${z.sign} (${CITY.source})`, z.plaque]);
    if (lang !== "de") expect(z.plaque).not.toBe(BLOCKS_COPY.de.place.zone.plaque);
    if (lang !== "en") expect(z.plaque).not.toBe(BLOCKS_COPY.en.place.zone.plaque);
  });

  it("the other languages print the same sentence in their words, the zone's description in English and marked as that", () => {
    const z = BLOCKS_COPY.fr.place.zone;
    const doubt = { ...CITY, unconfirmed: "x", unconfirmedNote: "y" };
    const html = zoneOf("fr", blockOfRules(doubt));
    expect(notes(html)[0]).toBe(`Köln: ${CITY.zone} ${z.sign} (${CITY.source}; ${z.doubt.replace(/\.$/u, "")})`);
    expect(all(html, 'span[lang="en"]').map((s) => text(s))).toEqual([CITY.zone]);
    // why the data is not given, and a lifted zone: the page's own words say it whole, no English beside them
    const ex = notes(zoneOf("fr", blockOfRules({ ...CITY, plakette: null, covered: false, excluded: true, excludedText: "Closed." })))[0] ?? "";
    expect(ex).toBe(`${fill(z.excluded, { name: "Köln" })} ${fill(z.source, { s: CITY.source })}`);
    const noSource = notes(zoneOf("fr", blockOfRules({ ...CITY, source: null })))[0] ?? "";
    expect(noSource).toBe(`${fill(z.named, { name: "Köln" })} ${z.sign}`);
  });
});
