/** The runtime list of sources and their legal entries (`site/source-list.ts`, `site/source-entry.ts`). SYNTHETIC rows throughout. */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { renderWith } from "./invented-source.js";
import { startApiStandIn } from "../e2e/api-stand-in.js";
import { resolveMotorwayPage } from "../src/lib/motorway-page.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { entryAnchor } from "../src/site/source-anchor.js";
import { LEGAL_COPY, entryLinkHtml, sourceEntries, sourceEntryHtml } from "../src/site/source-entry.js";
import { BUILT_CREDITS, hiddenSources, holdSourceRows, incompleteOf, licenceOf, listedIdOf, listedSources, refreshSourceList, sourceCredit, sourceCredits, sourceRowsOf } from "../src/site/source-list.js";
import { clearUsed, noteUsed } from "../src/site/source-used.js";

type Row = Record<string, unknown>;
const recorded = JSON.parse(readFileSync(new URL("./fixtures/api-snapshots/listSources.json", import.meta.url), "utf8")) as { data: Row[]; meta: Record<string, unknown> };
const NEW: Row = {
  family: "zz_new",
  publisher: "Testfeed (internal title), weekly",
  attribution: "Testdaten: Stadt Musterstadt, CC BY 4.0, bearbeitet",
  licence: "CC BY 4.0",
  licenceUrl: "https://creativecommons.org/licenses/by/4.0/",
  shareAlike: false,
  termsUrl: "https://example.org/terms",
  sourceUrl: "https://example.org/data",
};
const answer = (...more: Row[]): { data: Row[]; meta: Record<string, unknown> } => ({ ...recorded, data: [...recorded.data, ...more] });
const hold = (...more: Row[]): void => holdSourceRows(sourceRowsOf(answer(...more)));
const ids = (): string[] => listedSources().map((s) => s.credit.id);
const jsonFetch = (body: unknown, status = 200) => () => Promise.resolve({ status, headers: new Headers({ "content-type": "application/json" }), json: () => Promise.resolve(body) });
const logged = async (run: () => Promise<unknown>): Promise<string> => {
  const out: string[] = [];
  const spies = [process.stdout, process.stderr].map((s) => vi.spyOn(s, "write").mockImplementation((x) => (out.push(String(x)), true)));
  try {
    await run();
  } finally {
    for (const s of spies) s.mockRestore();
  }
  return out.join("");
};

afterEach(() => {
  holdSourceRows(null);
  clearUsed();
});

describe("the list of sources", () => {
  it("is the image's copy until the API answered, and the same lines in the same order after it", () => {
    expect(sourceCredits()).toEqual(BUILT_CREDITS);
    hold();
    expect(sourceCredits().slice(0, BUILT_CREDITS.length)).toEqual(BUILT_CREDITS);
    expect(sourceCredits()).toHaveLength(BUILT_CREDITS.length);
  });
  it("shows a new source when the API says so, without a release, and counts it", () => {
    hold({ ...NEW, shown: true });
    expect(ids()).toContain("zz_new");
    expect(sourceCredits()).toHaveLength(BUILT_CREDITS.length + 1);
    expect(sourceCredit("zz_new")?.text).toBe(NEW["attribution"]);
  });
  it("shows a new source the API says nothing of only once an answer credited it", () => {
    hold(NEW);
    expect(ids()).not.toContain("zz_new");
    expect(hiddenSources()).toContain("zz_new");
    noteUsed([{ family: "zz_new" }]);
    expect(ids()).toContain("zz_new");
  });
  it("lets `shown` decide alone: false hides a used source and one of the copy", () => {
    noteUsed([{ family: "zz_new" }]);
    const first = recorded.data.find((r) => BUILT_CREDITS.some((b) => b.id === r["family"]))!;
    holdSourceRows(sourceRowsOf({ ...recorded, data: [...recorded.data.map((r) => (r === first ? { ...r, shown: false } : r)), { ...NEW, shown: false }] }));
    expect(ids()).not.toContain("zz_new");
    expect(ids()).not.toContain(first["family"]);
  });
  it("takes a credit line's new words from the API", () => {
    const row = recorded.data.find((r) => BUILT_CREDITS.some((b) => b.id === r["family"]))!;
    holdSourceRows(sourceRowsOf({ ...recorded, data: recorded.data.map((r) => (r === row ? { ...r, attribution: "Neuer Name, neue Zeile" } : r)) }));
    expect(sourceCredit(String(row["family"]))?.text).toBe("Neuer Name, neue Zeile");
  });
  it("never lists, names or logs a source whose publisher is a private person, whatever the API says", async () => {
    const rows = recorded.data.map((r) => ({ ...r, shown: true }));
    const hidden = recorded.data.filter((r) => /Privatperson/u.test(JSON.stringify(r))).map((r) => String(r["family"]));
    expect(hidden.length).toBeGreaterThan(0);
    const log = await logged(() => refreshSourceList({ baseUrl: "http://api.test", fetchImpl: jsonFetch({ ...recorded, data: [...rows, { family: "zz_private", publisher: "Privatperson", attribution: "" }] }) }));
    const page = JSON.stringify(listedSources()) + [...sourceEntries("de").values()].join("") + JSON.stringify(hiddenSources()) + log;
    for (const id of [...hidden, "zz_private", "Privatperson"]) expect(page).not.toContain(id);
  });
  it("keeps the last good list when a refresh fails or answers no list", async () => {
    hold({ ...NEW, shown: true });
    for (const f of [jsonFetch({ data: [] , meta: {} }), jsonFetch({ error: "x" }, 503)]) {
      let good = true;
      const log = await logged(async () => (good = await refreshSourceList({ baseUrl: "http://api.test", fetchImpl: f })));
      expect(good).toBe(false);
      expect(log).toContain("source_list_refused");
      expect(ids()).toContain("zz_new");
    }
  });
  it("names a source it cannot credit in the log as a fault, never silently", async () => {
    const bad = { ...NEW, family: "zz_bare", attribution: "" };
    expect(incompleteOf([bad])).toEqual(["zz_bare"]);
    const log = await logged(() => refreshSourceList({ baseUrl: "http://api.test", fetchImpl: jsonFetch(answer(bad)) }));
    expect(log).toContain("source_incomplete");
    expect(log).toContain("zz_bare");
  });
});

describe("a source's legal entry", () => {
  const entry = (row: Row, lang: (typeof LIVE_LANGS)[number] = "de", meta: Record<string, unknown> = {}): string => {
    holdSourceRows(sourceRowsOf({ ...answer({ ...row, shown: true }), meta: { ...recorded.meta, ...meta } }, { meta }));
    return sourceEntryHtml(lang, listedSources().find((s) => s.credit.id === row["family"])!);
  };
  it("has every label in every language", () => {
    for (const l of LIVE_LANGS) for (const k of Object.keys(LEGAL_COPY.de) as (keyof typeof LEGAL_COPY.de)[]) expect(LEGAL_COPY[l][k], `${l}.${k}`).toMatch(/\S/u);
  });
  it("prints what the API states, and never its internal title", () => {
    const html = entry({ ...NEW, publisherName: "Stadt Musterstadt", sourceName: "Parken <1>", changesNote: "Koordinaten gerundet", termsCheckedAt: "2026-12-01" });
    for (const part of ["Stadt Musterstadt", "Parken &lt;1&gt;", "Koordinaten gerundet", "1. Dezember 2026", "https://creativecommons.org/licenses/by/4.0/", "https://example.org/terms"]) expect(html).toContain(part);
    expect(html).not.toContain("internal title");
    expect(entry(NEW)).not.toContain(LEGAL_COPY.de.publisher);
  });
  it("prints a label without a licence text word for word, says that none is linked, and links no home page as a licence text", () => {
    expect(licenceOf("LICENSE_FREE_USE_OPEN_DATA", "https://mobilithek.info/")).toEqual({ kind: "none", name: "LICENSE_FREE_USE_OPEN_DATA" });
    expect(licenceOf("CC BY 4.0", "https://example.org/")).toEqual({ kind: "none", name: "CC BY 4.0" });
    expect(licenceOf("Keine Lizenz gesetzt (AFIR)", "https://eur-lex.europa.eu/eli/reg/2023/1804/oj")).toEqual({ kind: "none", name: "Keine Lizenz gesetzt (AFIR)" });
    const html = entry({ ...NEW, licence: "LICENSE_FREE_USE_OPEN_DATA", licenceUrl: "https://mobilithek.info/" });
    expect(html).toContain(LEGAL_COPY.de.noText);
    expect(html).toContain("LICENSE_FREE_USE_OPEN_DATA");
    expect(html).not.toContain("mobilithek.info");
  });
  it("states share-alike with its licence, and where the copy of an ODbL database can be had", () => {
    const odbl = { ...NEW, licence: "ODbL 1.0", licenceUrl: "https://opendatacommons.org/licenses/odbl/1-0/", shareAlike: true };
    const html = entry(odbl, "de", { attribution: [{ family: "zz_new", shareAlikeOffer: "https://example.org/copy" }] });
    expect(html).toContain("https://example.org/copy");
    expect(html).toContain(LEGAL_COPY.de.shareAlike);
    expect(entry({ ...NEW, licence: "CC BY-SA 4.0", shareAlike: true })).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
  });
  it("prints a note word for word: German, and the API's English beside it on another page", () => {
    const meta = { notesByFamily: { zz_new: { condition: ["Nur so."], purpose: [] } } };
    for (const l of ["de", "tr"] as const) expect(all(entry(NEW, l, meta), "dd").filter((e) => e.attrs["lang"] === "de").map(text)).toContain("Nur so.");
  });
  it("holds no element that carries nothing: a part is its label and its text, on some 300 entries of one page", () => {
    holdSourceRows(sourceRowsOf(recorded));
    const html = [...sourceEntries("de").values()].join("");
    const count = (tag: string): number => all(html, tag).length;
    expect(count("dt")).toBeGreaterThan(250);
    expect(count("dd")).toBe(count("dt"));
    expect([count("div"), count("dt[lang]"), /<dd[^>]*translate="no"[^>]*><span/u.test(html)]).toEqual([0, 0, false]);
  });
  it("has one entry per source with facts, and a card's credit line leads to it", () => {
    hold();
    expect(sourceEntries("de").size).toBe(sourceCredits().length);
    const s = listedSources().find((x) => x.facts !== null)!;
    const link = entryLinkHtml("en", { family: s.credit.id, text: s.credit.text });
    expect(link).toContain(`#${entryAnchor(listedIdOf({ family: s.credit.id, text: s.credit.text })!)}`);
    // the entry is one closed fold, and the link's target is the fold: its line is in view before anything opens it
    expect(sourceEntryHtml("en", s)).toMatch(new RegExp(`^<details class="credit__legal" id="${entryAnchor(s.credit.id)}"><summary lang="en">[^<]+</summary><dl class="credit__facts">.*</dl></details>$`, "u"));
    expect(entryLinkHtml("en", { family: "zz_unknown", text: "nobody" })).toBe("");
  });
  it("the entry's line is a full tap target high, like every other control", () => {
    const css = readFileSync(new URL("../src/styles/site.css", import.meta.url), "utf8");
    expect(/^\.credit__legal > summary \{([^}]*)\}/mu.exec(css)?.[1]).toContain("min-height: var(--target);");
  });
  it("adds only that link to a page: every line, name and note stays as it was", { timeout: 60_000 }, async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-22T09:00:00Z"));
    const api = await startApiStandIn({});
    try {
      const page = () => renderWith(api.url, async (cache) => JSON.stringify(await resolveMotorwayPage("de", "a7", undefined, new URLSearchParams(), { cache, catalogue: cache, cardsBundle: true })));
      const before = await page();
      hold();
      const after = await page();
      expect(after.html).toContain("credit__entry");
      expect(after.html.replace(/ · <a class=\\"credit__entry\\".*?<\/a>/gu, "")).toBe(before.html);
    } finally {
      vi.useRealTimers();
      await api.close();
    }
  });
});
