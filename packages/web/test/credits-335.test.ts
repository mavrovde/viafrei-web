/**
 * No block can print a source's credit without the notes its licence asks for: one module writes the lines, each of its
 * functions prints the notes, and on every page kind with lists each credited source has its note beside it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { createApiCache, SITE_CACHE_RULES } from "../src/api/cache.js";
import type { Attribution, NowMeta } from "../src/shared/answer-meta.js";
import * as credits from "../src/shared/credit-lines.js";
import { codeOf } from "../src/lib/first-screen-css.js";
import { sourceCredit } from "../src/site/source-list.js";
import { creditTextOf } from "../src/site/summary-credit.js";
import { PAGES_OF_LISTS } from "./list-pages.js";

const source = (family: string, more: Partial<Attribution> = {}): Attribution =>
  ({ family, text: `Line of ${family}`, licence: "CC BY 4.0", licenceUrl: "https://example.org/licence", sourceUrl: `https://example.org/${family}`, shareAlike: false, domain: "roads", publisher: family, ...more }) as unknown as Attribution;
const [A, B] = [source("alpha"), source("beta", { shareAlike: true })];
const note = (...condition: string[]) => ({ condition, purpose: [] });
const META: NowMeta = { requestId: "r", generatedAt: "2026-12-25T09:00:00Z", language: "de", asOf: null, warnings: [], attribution: [A, B], notes: note("Note A <1>", "Note B"), notesByFamily: { alpha: note("Note A <1>"), beta: note("Note B") } };
const UNSPLIT: NowMeta = { ...META, notesByFamily: {} };
const NOW = new Date("2026-12-25T09:00:00Z");
const notesIn = (html: string): string[] => all(html, ".credit__note").map(text);

/** Every function that prints lines of an answer, given an answer and its sources. */
const PRINTED: Readonly<Record<string, (meta: NowMeta) => string>> = {
  creditLines: (meta) => credits.creditLines({ lang: "de", meta }).join(""),
  creditBlocks: (meta) => credits.creditBlocks({ lang: "de", meta }).join(""),
  creditsOf: (meta) => credits.creditsOf({ lang: "de", meta }),
  tileCredits: (meta) => credits.tileCredits({ lang: "de", meta }, meta.attribution),
  creditsOfSeveral: (meta) => credits.creditsOfSeveral("de", [{ ...META, attribution: [], notes: note(), notesByFamily: {} }, meta], meta.attribution),
  summaryCredit: (meta) => [A, B].map((of) => credits.summaryCredit("de", "marks", "line", { meta, source: of })).join(""),
  prescribedCredit: (meta) => [A, B].map((a) => credits.prescribedCredit({ lang: "de", meta }, a, NOW)).join(""),
  creditedRows: (meta) => credits.creditedRows({ lang: "de", meta }, meta.attribution, (line) => meta.attribution.map(line).join("")),
  notesLine: (meta) => credits.notesLine("de", [...new Set([...meta.notes.condition, ...meta.notes.purpose])], "de"),
  pricesCredit: (meta) => credits.pricesCredit("de", A, null, [...meta.notes.condition, ...meta.notes.purpose]),
};
/** What prints no line of an answer: it chooses sources or notes, or prints the register's own line. */
const OTHERS = ["notesOf", "notesOfLine", "oncePerFamily", "oncePerText", "withNotesOf", "withoutNotes", "withoutUnowned", "registerCreditHtml", "ownNotesHtml"];

describe("each function that prints a line prints its notes", () => {
  it("none is left out of this test", () => {
    expect([...Object.keys(PRINTED), ...OTHERS].sort()).toEqual(Object.keys(credits).sort());
  });
  it.each(Object.entries(PRINTED))("%s: every note once, word for word; of an answer that does not split them too", (_name, print) => {
    for (const meta of [META, UNSPLIT]) expect([...new Set(notesIn(print(meta)))].sort()).toEqual(["Note A <1>", "Note B"]);
  });
  it("a broken address links nothing: the source is named in plain text", () => {
    for (const bad of ["https://example.org/a b", "https://", "http://example.org", " https://example.org"]) {
      const line = credits.creditsOf({ lang: "de", meta: META }, [source("alpha", { sourceUrl: bad, licenceUrl: bad })]);
      expect([all(line, "p.credit").map(text).join("").includes("Line of alpha"), all(line, `a[href="${bad}"]`).length, all(line, "a").filter((e) => e.attrs["class"] !== "credit__entry").length], bad).toEqual([true, 0, 0]);
    }
  });
  it("a note stands in the line of its own source", () => {
    const lines = all(PRINTED["creditsOf"]!(META), "p.credit").map(text);
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => [l.includes("alpha"), l.includes("Note A"), l.includes("beta"), l.includes("Note B")])).toEqual([[true, true, false, false], [false, false, true, true]]);
  });
  it("one source of an answer owes its own note alone, and a source the answer does not credit none", () => {
    expect(notesIn(credits.creditsOf({ lang: "de", meta: META }, [A]))).toEqual(["Note A <1>"]);
    expect(notesIn(credits.creditsOf({ lang: "de", meta: UNSPLIT }, [source("ours")]))).toEqual([]);
    expect(credits.creditsOf({ lang: "de", meta: UNSPLIT }, [])).toBe("");
  });
  it("two sources with one line keep the note only one of them has", () => {
    const twin = { ...A, family: "alpha_counts" };
    const meta = { ...META, attribution: [twin, A] };
    expect(credits.oncePerText(meta, [twin, A])).toEqual([twin, A]);
    expect(credits.oncePerText({ ...meta, notesByFamily: {} }, [twin, A])).toEqual([twin]);
    const elsewhere = [{ ...A, sourceUrl: "https://example.org/other" }, { ...A, licenceUrl: "https://example.org/other" }];
    expect(credits.oncePerText({ ...meta, notesByFamily: {} }, [twin, ...elsewhere])).toEqual([twin, ...elsewhere]);
  });
  it("a note of the answer that no source carries is printed after its lines, once; the prices' line takes it", () => {
    const meta = { ...META, notes: note("Note A <1>", "Note B", "Caveat") };
    for (const [name, print] of Object.entries(PRINTED)) if (name !== "summaryCredit" && name !== "prescribedCredit") expect(notesIn(print(meta)).filter((n) => n === "Caveat"), name).toHaveLength(1);
    expect(credits.notesOfLine(meta, "alpha")).toEqual(["Note A <1>", "Caveat"]);
    expect(notesIn(credits.creditsOf({ lang: "de", meta: credits.withoutUnowned(meta) }))).toEqual(["Note A <1>", "Note B"]);
  });
  it("the credits of several answers: a loose note once, not beside its source a second time, and of the first answer alone where asked", () => {
    const first = { ...META, attribution: [B], notes: note("Note A <1>", "Loose"), notesByFamily: {} };
    const second = { ...META, attribution: [A], notes: note("Note A <1>", "Caveat"), notesByFamily: { alpha: note("Note A <1>") } };
    const third = { ...META, attribution: [A], notes: note("Third"), notesByFamily: {} };
    expect(notesIn(credits.creditsOfSeveral("de", [first, second, third], [A, B]))).toEqual(["Note A <1>", "Loose", "Caveat", "Third"]);
    expect(notesIn(credits.creditsOfSeveral("de", [first, second, third], [A, B], { looseOf: "first" }))).toEqual(["Note A <1>", "Loose"]);
    expect(notesIn(credits.creditsOfSeveral("de", [first, second, third], [A], { looseOf: "first" }))).toEqual(["Note A <1>"]);
  });
  it("the register's line prints its condition, summed up or not", () => {
    const line = { id: "x", text: "T", url: "https://example.org", licence: null, condition: "Only so & so", altered: "Data: T", verbatim: false, parts: null } as unknown as Parameters<typeof credits.registerCreditHtml>[0];
    for (const o of [{}, { summarised: true }, { entry: null }]) expect(credits.registerCreditHtml(line, "de", o)).toContain("Only so &amp; so");
  });
});

describe("no other module writes a line", () => {
  const src = join(import.meta.dirname, "..", "src");
  /**
   * Finished lines of map bases, whose words their publisher prescribes and which come with no note, and the line of a live
   * answer whose sources the register does not hold.
   */
  const FIXED = ["features/live-map/credits.ts", "generated/vg2500.ts", "lib/answer-html.ts"];
  it("by the design system's frame of the design system or by its own markup", () => {
    const writes = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(?:ts|astro)$/u.test(f) && f !== join("shared", "credit-lines.ts"))
      .filter((f) => /<(?:p|li) class="credit[ "]|import \{[^}]*\bcreditLine\b[^}]*\} from "@viafrei\/design"/u.test(codeOf(readFileSync(join(src, f), "utf8"))));
    expect(writes.sort()).toEqual(FIXED);
  });
});

describe("on every page kind with lists", () => {
  it("each line of a source has that source's note", async () => {
    const at = new Date("2026-12-24T10:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: at });
    const api = await startApiStandIn({ city: { mode: "answer", clock: at.getTime() } });
    /** SYNTHETIC: each credited family owes a note that names it. The texts seen, with the families that say each. */
    const owing = new Map<string, Set<string>>();
    const noteOf = (family: string): string => `Note of [${family}]`;
    const plant = (v: unknown): void => {
      if (typeof v !== "object" || v === null) return;
      const m = (v as { meta?: { attribution?: Attribution[]; notes?: unknown; notesByFamily?: unknown } }).meta;
      const list = Array.isArray(m?.attribution) ? m.attribution.filter((a) => typeof a.family === "string" && typeof a.text === "string") : [];
      if (m !== undefined && list.length > 0) {
        for (const a of list) owing.set(creditTextOf(a), (owing.get(creditTextOf(a)) ?? new Set()).add(a.family));
        m.notes = note(...list.map((a) => noteOf(a.family)));
        m.notesByFamily = Object.fromEntries(list.map((a) => [a.family, note(noteOf(a.family))]));
      }
      Object.values(v).forEach(plant);
    };
    const planted = async (url: string, init: unknown): Promise<Response> => {
      const r = await fetch(url, init as RequestInit);
      const body: unknown = await r.json();
      plant(body);
      return new Response(JSON.stringify(body), { status: r.status, headers: { "content-type": "application/json" } });
    };
    try {
      // our own compilation of the rules, credited beside our own words: no answer's source, so no answer's note
      const ours = sourceCredit("viafrei_rules")!.text;
      for (const [page, render] of Object.entries(PAGES_OF_LISTS)) {
        const html = await render(createApiCache({ baseUrl: api.url, fetchImpl: planted as never, env: {}, rules: SITE_CACHE_RULES }));
        const lines = all(html, "p.credit").flatMap((el) => {
          const link = all(el, "a")[0];
          const families = link === undefined ? undefined : owing.get(text(link));
          return families === undefined || text(link!) === ours ? [] : [{ line: text(el), families: [...families] }];
        });
        expect(lines.length, page).toBeGreaterThan(0);
        // a map's line of sources is finished as it is written, and these made-up notes are of no known kind: they stand in view beside it
        const inView = all(html, ".sources__note").map(text).join(" ");
        expect(lines.filter((l) => !l.families.some((f) => l.line.includes(noteOf(f)) || inView.includes(noteOf(f)))).map((l) => l.line), page).toEqual([]);
      }
    } finally {
      vi.useRealTimers();
      await api.close();
    }
  }, 120_000);
});
