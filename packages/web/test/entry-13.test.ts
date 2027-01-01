import { describe, expect, it } from "vitest";
import { type Lang, LIVE_LANGS as LANGS } from "../src/site/pages.js";
import { BLOCKS_COPY, fill } from "../src/blocks/copy.js";
import { all, text } from "@viafrei/design/testing";
import { delayText, entryHtml, footnoteHtml, impactHtml } from "../src/features/situation/entry.js";
import type { Situation } from "../src/features/situation/situation.js";
import { sourceNames } from "../src/features/situation/sources.js";
import { whenText } from "../src/features/situation/when.js";
import { directionHtml, townHtml, whereHtml } from "../src/features/situation/where.js";
import { snapshotOf } from "./api-mock.js";
import AROUND_COPY from "../src/blocks/copy/motorway-around.json" with { type: "json" };
import { junctionNameHtml } from "../src/blocks/junction-name.js";

type Conditions = { data: { situations: Situation[] }; meta: { generatedAt: string; attribution: { family: string; text: string }[] } };
const snap = snapshotOf<Conditions>("getMotorwayConditions");
if (snap === undefined) throw new Error("no recorded getMotorwayConditions");
const NOW = new Date(snap.meta.generatedAt);
const first = snap.data.situations[0] as Situation;
const with_ = (o: Partial<Situation>): Situation => ({ ...first, ...o });
const lines = (html: string): string[] => [...html.matchAll(/<span class="entry__l entry__([a-z]+)">/gu)].map((m) => m[1] ?? "");

const holes = (x: string): string[] => [...x.matchAll(/\{(\w+)\}/gu)].map((m) => m[1] ?? "").sort();
function leaves(x: unknown, path = ""): [string, string][] {
  return typeof x === "string" ? [[path, x]] : Object.entries(x as Record<string, unknown>).flatMap(([k, v]) => leaves(v, `${path}.${k}`));
}

describe("the entry's words", () => {
  it.each([...LANGS])("%s holds every German entry word with its placeholders, none empty", (lang) => {
    const de = new Map(leaves(BLOCKS_COPY.de.entries));
    const own = new Map(leaves(BLOCKS_COPY[lang].entries));
    expect([...own.keys()].sort()).toEqual([...de.keys()].sort());
    for (const [k, v] of de) {
      expect(own.get(k)?.trim(), `${lang} ${k}`).not.toBe("");
      expect(holes(own.get(k) ?? ""), `${lang} ${k}`).toEqual(holes(v));
    }
  });
});

describe("the shared entry from the API's road situation", () => {
  it("writes every recorded situation in the rule's order, with its source and map link", () => {
    for (const s of snap.data.situations) {
      const html = entryHtml("de", { situation: s, sources: sourceNames(snap.meta.attribution, s.sourceFamily) }, NOW);
      const order = lines(html);
      expect(order.filter((x) => x !== "where")).toEqual(["dir", "when", "impact", "what", "src", "wording"]);
      expect(html.indexOf('<span class="entry__l">') < 0 || s.kind === "jam").toBe(true);
      expect(html).toContain("gemeldet von ");
      expect(html).toContain("openstreetmap.org");
      expect(html).not.toContain("undefined");
    }
  });

  it("names no junction while the answer names none (today), and the pair when it does", () => {
    expect(lines(entryHtml("en", { situation: first, sources: [] }, NOW))).not.toContain("where");
    const pair = entryHtml("en", { situation: with_({ position: { junctionFrom: "Beispielort", junctionTo: "Musterort" } }), sources: [] }, NOW);
    expect(pair).toContain('between <span translate="no">Beispielort</span> and <span translate="no">Musterort</span>');
    const at = entryHtml("en", { situation: with_({ position: { junctionFrom: "Idstein", junctionTo: null } }), sources: [] }, NOW);
    expect(at).toContain('at <span translate="no">Idstein</span>');
    const numbered = entryHtml("de", { situation: with_({ position: { junctionFrom: "AS Nürnberg-Nord", junctionTo: null, junctionFromNumber: "85", junctionToNumber: null } }), sources: [] }, NOW);
    expect(numbered).toContain('bei <span translate="no">AS Nürnberg-Nord</span> (<span translate="no">85</span>)');
    const same = entryHtml("de", { situation: with_({ position: { junctionFrom: "AS Offenbach", junctionTo: "AK Offenbacher Kreuz", junctionFromNumber: "52", junctionToNumber: "52" } }), sources: [] }, NOW);
    expect(same).not.toContain("52");
  });

  it("a junction the API names bare gets its type word from the kind beside it, then its number (0.11.7's junctionNamed)", () => {
    const pair = { junctionFrom: "Nürnberg-Nord", junctionTo: "Nürnberg", junctionFromNumber: "85", junctionToNumber: "86", junctionFromKind: "junction", junctionToKind: "interchange" };
    const de = whereHtml("de", with_({ position: pair, town: null, state: null }));
    expect(de.replace(/<[^>]+>/gu, "")).toBe(fill(BLOCKS_COPY.de.entries.where.between, { a: "AS Nürnberg-Nord (85)", b: "AK Nürnberg (86)" }));
    // on a translated page the type stands in the page's words, never the German abbreviation
    const en = whereHtml("en", with_({ position: pair, town: null, state: null })).replace(/<[^>]+>/gu, "");
    expect(en).not.toMatch(/\bA[SKD] /u);
    expect(en).toContain("Nürnberg-Nord");
    // no kind: the name as the API gives it
    const bare = whereHtml("de", with_({ position: { junctionFrom: "Idstein", junctionTo: null }, town: null, state: null }));
    expect(bare.replace(/<[^>]+>/gu, "")).toBe(fill(BLOCKS_COPY.de.entries.where.at, { a: "Idstein" }));
  });

  it("at the to-junction alone when the answer names only it; a town without a page named, not linked", () => {
    const W = BLOCKS_COPY.en.entries.where;
    const to = whereHtml("en", with_({ position: { junctionFrom: null, junctionTo: "Beispielkreuz", junctionFromNumber: null, junctionToNumber: "12" }, town: null, state: null }));
    expect(to.replace(/<[^>]+>/gu, "")).toBe(fill(W.at, { a: "Beispielkreuz (12)" }));
    const town = whereHtml("en", with_({ position: null, town: { name: "Beispielstadt", slug: null }, state: null }));
    expect(all(town, "a")).toEqual([]);
    expect(all(town, "span").map(text)).toEqual(["Beispielstadt"]);
  });

  it("closed lanes of a total not given: the count alone", () => {
    const html = impactHtml("en", with_({ kind: "roadworks", blocked: false, lanes: { closed: 2, total: null } }));
    expect(all(html, "strong").map(text)).toEqual([fill(BLOCKS_COPY.en.entries.impact.lanes_closed_n, { n: 2 })]);
  });

  it("a situation on no junction is told in the municipality its point lies in, or near the nearest; its stretch's town goes before", () => {
    const near = { name: "Ellrich", slug: "ellrich", inside: true };
    const said = (lang: Lang, o: Partial<Situation>): string => whereHtml(lang, with_({ position: null, town: null, state: null, ...o })).replace(/<[^>]+>/gu, "");
    expect([said("de", { nearMunicipality: near }), said("en", { nearMunicipality: near }), said("ru", { nearMunicipality: near })]).toEqual(["in Ellrich", "in Ellrich", fill(BLOCKS_COPY.ru.entries.where.in, { town: "Ellrich" })]);
    expect([said("de", { nearMunicipality: { ...near, inside: false } }), said("en", { nearMunicipality: { ...near, inside: false } })]).toEqual(["bei Ellrich", "near Ellrich"]);
    expect([said("en", { nearMunicipality: null }), said("en", {})]).toEqual(["", ""]);
    expect(said("en", { town: { name: "Idstein", slug: null }, nearMunicipality: near })).toBe("near Idstein");
    const a = all(townHtml("en", { nearMunicipality: near }), "a");
    expect(a.map((x) => [x.attrs["href"], text(x)])).toEqual([["/en/place/ellrich", "Ellrich"]]);
    expect([townHtml("en", { nearMunicipality: near }, false), townHtml("en", { nearMunicipality: { ...near, slug: null } })].map((h) => [all(h, "a").length, h.replace(/<[^>]+>/gu, "")])).toEqual([[0, "in Ellrich"], [0, "in Ellrich"]]);
  });

  it.each(LANGS)("%s: the two sentences name the place and differ", (lang) => {
    const w = BLOCKS_COPY[lang].entries.where;
    for (const s of [w.in, w.near]) expect(s).toContain("{town}");
    expect(w.in).not.toBe(w.near);
  });

  it("says the proposed town and Land when the answer carries them", () => {
    const html = entryHtml("en", { situation: with_({ town: { name: "Idstein", slug: "idstein-06439008" }, state: "06" }), sources: [] }, NOW);
    expect(html).toMatch(/near <a href="\/en\/[^"]+\/idstein-06439008"><span translate="no">Idstein<\/span><\/a> · Hesse/u);
  });

  it("states only published impacts: a closure by its scope, closed lanes, a jam with its delay; else 'not stated'", () => {
    const en = BLOCKS_COPY.en.entries.impact;
    const imp = (o: Partial<Situation>): string => /entry__impact">(.*?)<\/span><span/u.exec(entryHtml("en", { situation: with_(o), sources: [] }, NOW))?.[1] ?? "";
    expect(imp({ kind: "closure", blocked: true, closureScope: "ramp" })).toContain(en.ramp_closed);
    expect(imp({ kind: "closure", blocked: true, closureScope: "carriageway" })).toContain(en.carriageway_closed);
    expect(imp({ kind: "closure", blocked: true, closureScope: null })).toContain(en.full_closure);
    expect(imp({ kind: "roadworks", blocked: false, lanes: { closed: 1, total: 3 } })).toContain("1 of 3 lanes closed");
    expect(imp({ kind: "jam", blocked: false, lanes: null, delayMin: 25 })).toBe(`<strong>${en.jam}</strong>`);
    expect(imp({ kind: "hazard", blocked: false, lanes: null })).toBe(`<strong>${en.danger}</strong>`);
    expect(entryHtml("en", { situation: with_({ kind: "jam", delayMin: 25 }), sources: [] }, NOW)).toContain('</span><span class="entry__l">+25 min</span><span class="entry__l entry__wording">');
    expect(delayText("en", with_({ kind: "jam", delayMin: null }))).toBe("");
    expect(delayText("en", with_({ kind: "closure", delayMin: 25 }))).toBe("");
    expect(imp({ kind: "roadworks", blocked: false, lanes: null, delayMin: null })).toContain(`entry__unknown">${en.unknown}`);
  });

  it("says when: running with its end, or the start ahead, or the open end", () => {
    const run = entryHtml("en", { situation: with_({ validity: { from: "2026-12-01T17:58:00Z", until: "2026-12-01T21:00:00Z" } }), sources: [] }, NOW);
    expect(run).toContain("in force now, ends in 2 hours");
    const ahead = entryHtml("en", { situation: with_({ validity: { from: "2026-12-07T06:00:00Z", until: "2026-12-08T06:00:00Z" } }), sources: [] }, NOW);
    expect(ahead).toContain("starts in 5 days");
    const open = entryHtml("en", { situation: with_({ validity: { from: "2026-12-01T17:58:00Z", until: null } }), sources: [] }, NOW);
    expect(open).toContain("end not reported · in force now");
  });

  it("says the direction: towards the publisher's place, marked as a name; else both, else unknown; a start not given is said", () => {
    expect(directionHtml("en", with_({ directionText: " Köln ", direction: "east" }))).toBe('towards <span translate="no">Köln</span>');
    expect(directionHtml("en", with_({ directionText: " ", direction: "both" }))).toBe(BLOCKS_COPY.en.entries.dir.both);
    expect(directionHtml("en", with_({ directionText: null, direction: "east" }))).toBe(BLOCKS_COPY.en.entries.dir.unknown);
    expect(whenText("en", with_({ validity: { from: "unknown", until: null } }), NOW)).toBe(BLOCKS_COPY.en.entries.when.unknown);
  });

  it("quotes the publisher's German once on the German page; a translated page says the text is German only and prints none of it (0.11.7's `messageTextHtml`, #449)", () => {
    const en = entryHtml("en", { situation: first, sources: [] }, NOW);
    expect(en).not.toContain("A3 Beispielmeldung 1");
    expect(en).toContain(`${BLOCKS_COPY.en.entries.wording}: ${BLOCKS_COPY.en.entries.germanOnlyText}`);
    expect(entryHtml("de", { situation: first, sources: [] }, NOW)).toContain("<q>A3 Beispielmeldung 1");
    expect(entryHtml("en", { situation: with_({ headline: "", description: null }), sources: [] }, NOW)).not.toContain("entry__wording");
  });

  it("takes a card's own what line, hides the wording on ask, and appends a card's detail", () => {
    const html = entryHtml("en", { situation: first, sources: [], what: "Umbau AK Kaiserberg", wordingHidden: true, tail: '<span class="motorway__jam">x</span>' }, NOW);
    expect(html).toContain('entry__what">Umbau AK Kaiserberg</span>');
    expect(html).not.toContain("entry__wording");
    expect(html.endsWith('<span class="motorway__jam">x</span></div>')).toBe(true);
  });

  it("has a map link only for a point inside Germany's box", () => {
    expect(entryHtml("en", { situation: with_({ location: null }), sources: [] }, NOW)).not.toContain("openstreetmap");
    expect(entryHtml("en", { situation: with_({ location: { lat: 0, lon: 0 } }), sources: [] }, NOW)).not.toContain("openstreetmap");
  });

  it("is written in all 22 languages from the main app's entry words", () => {
    for (const lang of LANGS) {
      const html = entryHtml(lang, { situation: first, sources: ["Autobahn GmbH"] }, NOW);
      expect(html, lang).toContain(BLOCKS_COPY[lang].entries.kinds.jam);
      expect(html, lang).not.toMatch(/\{[a-z]+\}/u);
      expect(footnoteHtml(lang, 2), lang).toContain("2");
    }
    expect(footnoteHtml("en", 0)).toBe("");
  });

  it("matches its golden: every recorded situation in German and English", async () => {
    const rows = snap.data.situations.flatMap((s) =>
      (["de", "en"] as const).map((lang) => `${lang}\t${s.id}\t${entryHtml(lang, { situation: s, sources: sourceNames(snap.meta.attribution, s.sourceFamily) }, NOW).replace(/\s+/gu, " ")}`),
    );
    await expect(`${rows.join("\n")}\n`).toMatchFileSnapshot("./__golden__/entry-13.tsv");
  });
});

// prod 2026-12-16 (web 0.12.11, /uk/autobahn/a7): "розв&#39;язка" stood on the page as written, the junction word's copy
// held its apostrophe already escaped and the render escaped it once more. The copy holds plain text; the render escapes
// it exactly once, in every language whose words carry an apostrophe
describe("the copy is plain text, escaped once in the page", () => {
  const ENTITY = /&(?:#[0-9]+|#x[0-9a-f]+|[a-z]+);/iu;
  const APOS = /['’ʼ]/u;
  // the text a browser shows: the tags gone, each entity read once
  const shown = (h: string): string => h.replace(/<[^>]+>/gu, "").replace(/&#39;/gu, "'").replace(/&quot;/gu, '"').replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&amp;/gu, "&");
  const strings = (v: unknown, at: string, out: [string, string][]): [string, string][] => {
    if (typeof v === "string") out.push([at, v]);
    else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${at}.${String(i)}`, out));
    else if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) strings(x, `${at}.${k}`, out);
    return out;
  };
  it("no copy string of any language holds an HTML entity (the render escapes it)", () => {
    const all = [...strings(BLOCKS_COPY, "blocks", []), ...strings(AROUND_COPY, "around", [])];
    expect(all.length).toBeGreaterThan(1000);
    expect(all.filter(([, s]) => ENTITY.test(s)).map(([at]) => at)).toEqual([]);
  });
  it("a junction named in the page's words: each language's apostrophe escaped once, never twice", () => {
    const words = AROUND_COPY.langs as Readonly<Record<string, { readonly exit: string; readonly interchange: string }>>;
    const withApos = LANGS.filter((l) => APOS.test(words[l]?.exit ?? "") || APOS.test(words[l]?.interchange ?? ""));
    expect(withApos).toContain("uk");
    for (const lang of LANGS) {
      for (const [full, word] of [["AS Neumünster-Nord", words[lang]!.exit], ["AK Kassel-Mitte", words[lang]!.interchange]] as const) {
        const html = junctionNameHtml(lang, full);
        expect(html, `${lang} ${full}`).not.toMatch(/&amp;(?:#|[a-z]+;)/u);
        // read back once (as a browser does), the words are the copy's, the name the API's
        if (APOS.test(word)) expect(shown(html), `${lang} ${full}`).toBe(fill(word, { n: full.slice(3) }));
      }
      // the same in a row's place (the entry's "at {a}")
      const row = whereHtml(lang, with_({ position: { junctionFrom: "Neumünster-Nord", junctionTo: null, junctionFromKind: "junction" }, town: null, state: null }));
      expect(row, lang).not.toMatch(/&amp;(?:#|[a-z]+;)/u);
      if (APOS.test(words[lang]!.exit)) expect(shown(row), lang).toContain(fill(words[lang]!.exit, { n: "Neumünster-Nord" }));
    }
  });
});
