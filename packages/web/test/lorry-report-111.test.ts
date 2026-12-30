/**
 * viafrei-api #111, criterion A1 as the owner amended it on 2026-12-22: after the driver accepted the terms, a lorry
 * park shows the PUBLISHED percentage, the status, its age and the site's STATIC capacity, labelled as static. Never a
 * free-space figure nobody published; a missing percentage or capacity says nothing, never 0; before the acceptance
 * nothing of it; an API that does not send the new field yet: the row as before.
 *
 * The contract is the merged API's (`fixtures/api-111/parking-report.json`, cut from viafrei-api's openapi.json and its
 * recorded example at the commit the file names).
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { readFileSync } from "node:fs";
import { LIVE_LANGS as LANGS } from "../src/site/pages.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { lorryReportRow as reportRowAt, parkingRow as rowAt, percentText, statesPercent } from "../src/features/place/parking-rows.js";
import type { Lang } from "../src/site/pages.js";
import { numberFormat } from "../src/lib/intl-formats.js";
import { createApiCache } from "../src/api/cache.js";
import { SID_ACCEPT, SID_ROUTE, sidFiguresHtml, sidGateHtml, sidRoute } from "../src/lib/sid.js";
import { SID_CREDIT, SID_FAMILY } from "../e2e/api-world-sid.js";
import { API_BASE, createApiMock, snapshotOf, type MockReply } from "./api-mock.js";

type Row = Record<string, unknown>;
type Schema = { readonly properties: Record<string, { readonly type?: unknown; readonly enum?: readonly string[]; readonly description?: string }>; readonly required: readonly string[] };
const CONTRACT = JSON.parse(readFileSync(new URL("./fixtures/api-111/parking-report.json", import.meta.url), "utf8")) as {
  readonly source: { readonly repository: string; readonly commit: string };
  readonly schema: { readonly occupancy: Schema; readonly capacityTruck: { readonly description: string } };
  readonly example: { readonly response: { readonly data: readonly Row[] } };
};

const NOW = new Date("2026-12-22T11:00:00Z");
const AT = "2026-12-22T10:55:00Z";
/** A report as the Toll Collect SID publishes it: no free count, no total; the percentage and the status. */
const report = (state: string, percent: number | null): Row => ({ free: null, total: null, percent, state, observedAt: AT });
const site = (occupancy: Row | null, extra: Row = {}): Row => ({ id: "sid:4711", name: "Rastplatz Sidfeld", kind: "truck", sourceFamily: SID_FAMILY, termsRequired: false, capacityTruck: 120, distanceM: 900, occupancy, ...extra });
const lorryReportRow = (lang: Lang, x: Row): string => reportRowAt(lang, x, NOW);
const parkingRow = (lang: Lang, card: "parking" | "lorry", x: Row): string => rowAt(lang, card, x, NOW);
const textOf = (html: string): string => html.replace(/<[^>]+>/gu, "");
const words = (lang: (typeof LANGS)[number]) => BLOCKS_COPY[lang].place.parking;
/** The percentage as the row says it: the language's sentence around the language's own percent form. */
const pctSaid = (lang: (typeof LANGS)[number], n: number): string => fill(words(lang).pctShare, { p: percentText(lang, n) });
/** The spaces a percent form may use (no-break, narrow no-break) as plain ones, to state a form in a test. */
const plain = (s: string): string => s.replace(/[\u00a0\u202f]/gu, " ");

describe("the contract of the report (viafrei-api, merged)", () => {
  const occ = CONTRACT.schema.occupancy;
  it("is cut from the API's own files at a named commit", () => {
    expect(CONTRACT.source).toMatchObject({ repository: "viafrei-api" });
    expect(CONTRACT.source.commit).toMatch(/^[0-9a-f]{7,40}$/u);
  });

  it("states the percentage as a number or null, required, never computed; no free count and no total for this source", () => {
    expect(occ.required).toEqual(expect.arrayContaining(["free", "total", "percent", "state"]));
    expect(occ.properties["percent"]?.type).toEqual(["number", "null"]);
    expect(occ.properties["percent"]?.description).toContain("never computed from free and total");
    expect(occ.properties["free"]?.description).toContain("none is derived from the percentage");
    expect(CONTRACT.schema.capacityTruck.description).toContain("static capacity");
  });

  it("the statuses the row words are the contract's; the rest of its open list says nothing", () => {
    expect(occ.properties["state"]?.enum).toEqual(["free", "filling", "full", "closed", "unknown", "other"]);
    const p = words("de");
    const said = (state: string): string => /<span class="pcard__state">([^<]*)<\/span>/u.exec(lorryReportRow("de", site(report(state, null))))?.[1] ?? "";
    expect((occ.properties["state"]?.enum ?? []).map(said)).toEqual([p.stFree, p.stFilling, p.full, p.closed, "", ""]);
    expect(said("something-new")).toBe("");
  });

  it("the test's reports and the API's recorded example are of that shape", () => {
    for (const o of [report("filling", 85), ...CONTRACT.example.response.data.map((x) => x["occupancy"] as Row)]) {
      expect(Object.keys(o).sort()).toEqual(Object.keys(occ.properties).sort());
      expect(statesPercent(o)).toBe(true);
    }
  });
});

describe("after the acceptance: the percentage, the status, the age, the static capacity", () => {
  it.each([...LANGS])("%s: all four, in the page's words; no free-space figure", (lang) => {
    const p = words(lang);
    const html = sidFiguresHtml(lang, [site(report("filling", 85))], "", NOW);
    const row = textOf(/<li>[^]*<\/li>/u.exec(html)?.[0] ?? "");
    expect(row).toContain(pctSaid(lang, 85));
    expect(row).toContain(p.stFilling);
    expect(row).toContain(fill(p.capStatic, { n: 120 }));
    expect(html).toMatch(/<time datetime="2026-12-22T10:55:00\.000Z">[^<]+<\/time>/u);
    // a capacity in the thousands is grouped as the language groups it ("1.200" in German)
    const many = textOf(lorryReportRow(lang, site(report("filling", 85), { capacityTruck: 12_000 })));
    expect(many).toContain(fill(p.capStatic, { n: numberFormat(lang).format(12_000) }));
    expect(many).not.toContain("12000");
    // nothing derived: 120 spaces at 85 % would be 18 free, and the free words are not used at all
    for (const n of [18, 102, 120, 0]) expect(row, `${lang} ${String(n)}`).not.toContain(fill(p.free, { n }));
    expect(row).not.toContain(fill(p.truck, { n: 120 }) + " ·");
  });

  it.each([...LANGS])("%s: the capacity's label says in its own words that it is a fixed figure (not the plain count's words)", (lang) => {
    const p = words(lang);
    expect(p.capStatic).toContain("{n}");
    expect(p.capStatic).not.toBe(p.truck);
    expect(p.capStatic.length).toBeGreaterThan(p.truck.length);
    for (const k of ["stFree", "stFilling", "capStatic"] as const) expect(p[k].trim(), k).not.toBe("");
  });

  it("every language has its own words (none left in German or English, bar a shared word)", () => {
    for (const k of ["stFilling", "capStatic"] as const) {
      const seen = new Set(LANGS.map((l) => words(l)[k]));
      expect(seen.size, k).toBeGreaterThanOrEqual(LANGS.length - 1);
    }
    expect(new Set(LANGS.map((l) => BLOCKS_COPY[l].sid.unread)).size).toBe(LANGS.length);
  });

  it.each([...LANGS])("%s: each status with its percentage as published (0 and above 100 too)", (lang) => {
    const p = words(lang);
    const state = (o: Row): string => /<span class="pcard__state">([^<]*)<\/span>/u.exec(lorryReportRow(lang, site(o)))?.[1] ?? "";
    expect(state(report("free", 0))).toBe(`${p.stFree}, ${pctSaid(lang, 0)}`);
    expect(state(report("filling", 60))).toBe(`${p.stFilling}, ${pctSaid(lang, 60)}`);
    expect(state(report("full", 105))).toBe(`${p.full}, ${pctSaid(lang, 105)}`);
    expect(state(report("closed", null))).toBe(p.closed);
    expect(state(report("unknown", 40))).toBe(pctSaid(lang, 40));
  });

  it.each([...LANGS])("%s: a missing percentage or capacity says nothing about it, never 0", (lang) => {
    const p = words(lang);
    const noPct = textOf(lorryReportRow(lang, site(report("free", null))));
    expect(noPct).toContain(p.stFree);
    expect(noPct).not.toContain(pctSaid(lang, 0));
    expect(noPct).not.toMatch(/%/u);
    for (const capacityTruck of [null, 0, undefined, "120"]) {
      const noCap = lorryReportRow(lang, site(report("filling", 85), { capacityTruck }));
      expect(textOf(noCap), String(capacityTruck)).not.toContain(fill(p.capStatic, { n: 120 }));
      expect(textOf(noCap)).not.toContain(fill(p.capStatic, { n: 0 }));
      expect(textOf(noCap)).toContain(pctSaid(lang, 85));
    }
    // neither, and a status the row does not word: the name and the age alone
    const bare = sidFiguresHtml(lang, [site(report("unknown", null), { capacityTruck: null })], "", NOW);
    expect(bare).not.toContain("pcard__state");
    expect(textOf(bare)).not.toContain(fill(p.capStatic, { n: 120 }));
    expect(bare).toMatch(/<time datetime="[^"]+">/u);
  });
});

describe("an API that does not send the new field yet: the row as before", () => {
  it.each([...LANGS])("%s: a reading without `percent` is written by the earlier row, byte for byte", (lang) => {
    for (const occupancy of [{ state: "open", free: 987, total: 1000, observedAt: AT }, { state: "full", free: null, total: null, observedAt: AT }, { state: "free", free: null, total: null, observedAt: AT }]) {
      const x = site(occupancy);
      expect(statesPercent(occupancy)).toBe(false);
      expect(lorryReportRow(lang, x)).toBe(parkingRow(lang, "lorry", x));
      expect(textOf(lorryReportRow(lang, x))).not.toContain(fill(words(lang).capStatic, { n: 120 }));
    }
  });

  it("a source that does publish a free count keeps its row (the count was published, nothing is derived)", () => {
    const x = site({ free: 106, total: 231, percent: null, state: "free", observedAt: AT }, { capacityTruck: null });
    expect(lorryReportRow("de", x)).toBe(parkingRow("de", "lorry", x));
  });
});

describe("before the acceptance: nothing of it", () => {
  it.each([...LANGS])("%s: a withheld site shows no percentage, no status and no capacity label, whatever the answer carries", (lang) => {
    const p = words(lang);
    const withheld = site(report("filling", 85), { termsRequired: true });
    for (const html of [parkingRow(lang, "lorry", withheld), lorryReportRow(lang, withheld), sidGateHtml(lang, "50.940000,6.957500", ["sid:4711"])]) {
      const t = textOf(html);
      expect(t).not.toContain(pctSaid(lang, 85));
      expect(t).not.toContain(p.stFilling);
      expect(t).not.toContain(fill(p.capStatic, { n: 120 }));
      expect(html).not.toContain("pcard__state");
    }
  });

  it("the page's own row never states the report of the new contract either (the click's fragment alone does)", () => {
    const row = parkingRow("de", "lorry", site(report("filling", 85)));
    expect(row).not.toContain("85");
    expect(row).not.toContain(fill(words("de").capStatic, { n: 120 }));
  });
});

describe("POST /fragment/sid: the report and the provider's purpose note as the API delivers it", () => {
  const recorded = snapshotOf<{ data: Row[]; meta: Record<string, unknown> }>("listParkingOptions")!;
  const PURPOSE = { de: "Nur als Hilfe zum Erkennen belegter Flächen (Testtext).", en: "Only an aid for recognising occupied space (test text)." };
  const answer = (notes: boolean) => (url: URL): MockReply => {
    const accepted = url.searchParams.get("accept_terms") === SID_ACCEPT;
    const lang = url.searchParams.get("lang") === "de" ? "de" : "en";
    const data = [{ ...recorded.data[0], ...site(accepted ? report("filling", 85) : null, { termsRequired: !accepted }) }];
    const notesByFamily = notes && accepted ? { [SID_FAMILY]: { condition: [], purpose: [PURPOSE[lang]] } } : {};
    return { status: 200, body: { data, meta: { ...recorded.meta, notesByFamily, attribution: [...(recorded.meta["attribution"] as Row[]), SID_CREDIT] } } };
  };
  const ask = async (lang: string, notes: boolean, accept: unknown = SID_ACCEPT): Promise<{ readonly status: number; readonly body: string; readonly calls: number }> => {
    const m = createApiMock({ fields: "all", respond: { listParkingOptions: answer(notes) } });
    const o = { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2000 };
    const r = await sidRoute(new Request(`https://viafrei.de${SID_ROUTE}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ at: "50.940000,6.957500", ids: "sid:4711", lang, accept }) }), o);
    return { status: r.status, body: await r.text(), calls: m.calls.length };
  };

  it.each([...LANGS])("%s: the figures with the note verbatim, once, in the language the API wrote it in", async (lang) => {
    const { status, body } = await ask(lang, true);
    expect(status).toBe(200);
    const p = words(lang);
    expect(textOf(body)).toContain(pctSaid(lang, 85));
    expect(textOf(body)).toContain(fill(p.capStatic, { n: 120 }));
    const note = PURPOSE[lang === "de" ? "de" : "en"];
    expect(body.split(note).length - 1).toBe(1);
    // the credit line of the family carries its notes (`creditsOf`), so the block writes no second copy
  });

  it("an API that states no purpose note: no such line, the figures and the site's own notices as before", async () => {
    const { body } = await ask("de", false);
    expect(all(body, "p.credit--note .credit__note").map(text)).not.toContain(PURPOSE.en);
    expect(body).not.toContain(PURPOSE.de);
    expect(body).toContain("sid-notice");
  });

  it("without the token nothing is read and nothing of the report leaves", async () => {
    const r = await ask("de", true, "sid-terms-0");
    expect([r.status, r.body, r.calls]).toEqual([403, "", 0]);
  });

  it("the note is written by the block itself when no credit line carries it", () => {
    const html = sidFiguresHtml("en", [site(report("filling", 85))], "", NOW, [PURPOSE.en, PURPOSE.en, " "]);
    expect(html.split(`<span class="credit__note" lang="en">${PURPOSE.en}</span>`).length - 1).toBe(1);
    expect(sidFiguresHtml("de", [site(report("filling", 85))], `<p class="credit">${PURPOSE.de}</p>`, NOW, [PURPOSE.de]).split(PURPOSE.de).length - 1).toBe(1);
    // no figure, no note
    expect(sidFiguresHtml("de", [site(null)], "", NOW, [PURPOSE.de])).toBe('<div class="sid-figures"></div>');
  });
});

describe("the percentage in the page language's own number and percent form", () => {
  const said = (lang: (typeof LANGS)[number], percent: number): string => plain(/<span class="pcard__state">([^<]*)<\/span>/u.exec(lorryReportRow(lang, site(report("unknown", percent))))?.[1] ?? "");

  it("de, en, fr, tr: the sign where the language puts it, with the language's own space", () => {
    expect(said("de", 85)).toBe("zu 85 % belegt");
    expect(said("en", 85)).toBe("85% occupied");
    expect(said("fr", 85)).toBe("occupé à 85 %");
    expect(said("tr", 85)).toBe("%85 dolu");
    // the space before the sign is the language's no-break one, never a breaking space
    expect(lorryReportRow("de", site(report("unknown", 85)))).toContain("85 %");
  });

  it("a decimal value keeps its decimal, with the language's own mark", () => {
    expect(said("de", 12.5)).toBe("zu 12,5 % belegt");
    expect(said("en", 12.5)).toBe("12.5% occupied");
    expect(said("fr", 12.5)).toBe("occupé à 12,5 %");
    expect(said("tr", 12.5)).toBe("%12,5 dolu");
    expect(said("de", 100)).toBe("zu 100 % belegt");
  });

  it.each([...LANGS])("%s: the sentence carries the figure once and no sign of its own (the form brings it)", (lang) => {
    const p = words(lang);
    expect(p.pctShare).toContain("{p}");
    expect(p.pctShare).not.toContain("%");
    expect(said(lang, 85).split("%").length - 1).toBe(1);
    expect(said(lang, 85)).toMatch(/85/u);
  });
});

describe("each new string is written in the script of its catalogue", () => {
  const CYRILLIC = new Set(["ru", "bg", "uk", "sr"]);
  const scriptOf = (lang: string): RegExp => (CYRILLIC.has(lang) ? /\p{Script=Cyrillic}/u : lang === "el" ? /\p{Script=Greek}/u : /\p{Script=Latin}/u);
  it.each([...LANGS])("%s: every letter of the status words, the capacity label, the percentage sentence and the quiet line", (lang) => {
    const p = words(lang);
    const own = scriptOf(lang);
    for (const [key, s] of Object.entries({ stFree: p.stFree, stFilling: p.stFilling, capStatic: p.capStatic, pctShare: p.pctShare, unread: BLOCKS_COPY[lang].sid.unread })) {
      const letters = [...s.replace(/\{[a-z]+\}/gu, "")].filter((c) => /\p{L}/u.test(c));
      expect(letters.length, key).toBeGreaterThan(0);
      expect(letters.filter((c) => !own.test(c)).join(""), `${lang} ${key}: ${s}`).toBe("");
    }
    // and the catalogue itself is of that script: the words these stand beside
    expect([...p.full].filter((c) => /\p{L}/u.test(c)).every((c) => own.test(c)), lang).toBe(true);
  });
});
