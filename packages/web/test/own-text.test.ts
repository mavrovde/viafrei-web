/**
 * A page has a text of its own (viafrei-web#358): every kind of page of an object says first what holds of this one object,
 * and what is the same on every page of its kind stands on none of them, or once, on the page above.
 *
 * Measured over the API's stand-in, whose pages of a kind differ less than real ones (one answer serves many objects), so a
 * bound here holds the site's own words down; it is no figure of production.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { listMotorways } from "../e2e/api-world-motorway.js";
import { AUTOHOF_FUEL_SLUG } from "../e2e/energy-autohof.js";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { headingOf, headingParts } from "../src/site/meta.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { exitSlug } from "../src/site/slug.js";
import { type SitePages, startSitePages } from "./site-pages.js";

const [A7] = listMotorways(new URLSearchParams({ road: "A7", with_exits: "true" })) as readonly { readonly exits?: readonly { readonly number: string | null; readonly name: string }[] }[];
const EXITS = (A7?.exits ?? []).slice(1, 4).map((e) => exitSlug({ no: e.number, name: e.name }));

type Subject = { readonly path: string; readonly params: Readonly<Record<string, string>> };
/** `equalMax`: the most of a page's characters that may stand on another page of the kind too, in percent, `sharedMax`: in characters; `ownMin`: the least it has for itself. */
type Kind = { readonly file: string; readonly subjects: readonly Subject[]; readonly equalMax: number; readonly sharedMax: number; readonly ownMin: number };
const of = (dir: string, slugs: readonly string[], key = "slug", also: Readonly<Record<string, string>> = {}): readonly Subject[] => slugs.map((s) => ({ path: `/${dir}/${s}`, params: { ...also, [key]: s } }));
const KINDS: Readonly<Record<string, Kind>> = {
  exit: { file: "autobahn/[road]/[...rest].astro", subjects: of("autobahn/a7", EXITS, "rest", { road: "a7" }), equalMax: 93, sharedMax: 19_000, ownMin: 1_500 },
  motorway: { file: "autobahn/[road]/[...rest].astro", subjects: of("autobahn", ["a7", "a3", "a1"], "road"), equalMax: 96, sharedMax: 17_700, ownMin: 950 },
  place: { file: "place/[slug].astro", subjects: of("place", ["koeln", "bonn", "kitzingen"]), equalMax: 90, sharedMax: 12_800, ownMin: 1_400 },
  state: { file: "state/[slug].astro", subjects: of("state", ["nordrhein-westfalen", "bayern", "hessen"]), equalMax: 98, sharedMax: 3_400, ownMin: 90 },
  station: { file: "station/[slug].astro", subjects: of("station", ["koeln-hbf", "bonn-hbf", "aachen-hbf"]), equalMax: 96, sharedMax: 16_000, ownMin: 800 },
  road: { file: "road/[...rest].astro", subjects: of("road", ["b51", "b9", "b1"], "rest"), equalMax: 98, sharedMax: 1_750, ownMin: 40 },
  charging: { file: "charging/[slug].astro", subjects: of("charging", ["rheinenergie-koeln-deutz-muelheimer-str-yddehaviuu", "tanke-cologne-caecilienstr-yzbmbnvyvh", "enbw-mobility-ag-co-kg-koeln-max-planck-str-mkvswbnuzp"]), equalMax: 90, sharedMax: 11_700, ownMin: 1_300 },
  fuel: { file: "fuel/[slug].astro", subjects: of("fuel", [AUTOHOF_FUEL_SLUG, "aral-fulda-hauptstrasse-wcmsxofnfs"]), equalMax: 82, sharedMax: 11_400, ownMin: 2_600 },
};

/** The words a reader sees in the page's body: without scripts, templates and the sources' credit lines, which are each source's own. */
function wordsOf(html: string): readonly string[] {
  const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? "";
  const seen = main.replace(/<(script|style|svg|template|noscript)\b[\s\S]*?<\/\1>/gu, " ").replace(/<details class="sources[\s\S]*?<\/details>/gu, " ").replace(/<p class="credit[\s\S]*?<\/p>/gu, " ");
  return seen.split(/<[^>]*>/u).map((x) => x.replace(/\s+/gu, " ").trim()).filter((x) => /\p{L}/u.test(x));
}

let site: SitePages;
const pages = new Map<string, readonly { readonly path: string; readonly html: string }[]>();
beforeAll(async () => {
  site = await startSitePages();
  for (const [name, kind] of Object.entries(KINDS)) {
    const read: { path: string; html: string }[] = [];
    for (const s of kind.subjects) {
      const r = await site.answer(`[lang]/${kind.file}`, `/de${s.path}`, { lang: "de", ...s.params }, "de");
      expect(r.status, s.path).toBe(200);
      read.push({ path: s.path, html: await r.text() });
    }
    pages.set(name, read);
  }
}, 120_000);
afterAll(async () => site.close());

describe.each(Object.entries(KINDS))("the pages of a %s", (name, kind) => {
  it("have a text of their own", () => {
    const read = (pages.get(name) ?? []).map((p) => ({ ...p, words: wordsOf(p.html) }));
    for (const p of read) {
      const others = new Set(read.filter((o) => o !== p).flatMap((o) => o.words));
      const size = p.words.join("").length;
      const own = p.words.filter((x) => !others.has(x)).join("").length;
      const equal = Math.round(100 - (100 * own) / size);
      expect(equal, `${p.path}: ${String(own)} of ${String(size)} characters are its own`).toBeLessThanOrEqual(kind.equalMax);
      expect(size - own, `${p.path}: what is the same on another page belongs on the page above, or is loaded when it is opened`).toBeLessThanOrEqual(kind.sharedMax);
      expect(own, p.path).toBeGreaterThanOrEqual(kind.ownMin);
    }
  });

  it("say what holds of the object before the sources and the jumps, each sentence once", () => {
    for (const { path, html } of pages.get(name) ?? []) {
      const block = /id="page-first"[\s\S]*?(?=<nav class="jumps"|<p class="pagefirst__sources"|$)/u.exec(html)?.[0] ?? "";
      const lead = /<p class="lead[^"]*">[\s\S]*?<\/p>/u.exec(block)?.[0] ?? "";
      const said = text(first(lead, "p") ?? { text: "" }).trim();
      expect(said, path).not.toBe("");
      const page = text(first(html, "main") ?? { text: "" });
      expect(page.split(said).length - 1, `${path}: ${said}`).toBe(1);
    }
  });

  it("are headed by the object and what people look for, as their title is", () => {
    for (const { path, html } of pages.get(name) ?? []) {
      const h1 = text(all(html, "main h1")[0] ?? { text: "" }).trim();
      const title = text(all(html, "head title")[0] ?? { text: "" });
      if (name === "charging" || name === "fuel") {
        // the object, then where it is: the names of the title, each said (`EnergyHeading`)
        const words = headingOf(title).split(/[\s,]+/u);
        const lead = text(first(html, "p.pagelead")!);
        expect(words.filter((w) => !`${h1} ${lead}`.includes(w)), `${path}: ${h1} | ${title}`).toEqual([]);
        expect(h1, path).toMatch(name === "fuel" ? /Tankstelle|Rastanlage/u : /[Ll]ade(?:station|park)/u);
        continue;
      }
      if (name === "state") continue; // its heading is a line of its own words (`state.title`)
      expect(headingOf(title).startsWith(headingParts(h1).object.replace(/:$/u, "")) || h1.startsWith(headingOf(title)), `${path}: ${h1} | ${title}`).toBe(true);
      expect(h1, path).toMatch(/: \S/u);
    }
  });
});

describe("what is the same on every exit of a motorway", () => {
  it("stands on the motorway's page, which the exit's page links", () => {
    const [road] = pages.get("motorway") ?? [];
    const shared = ['<form class="motorway__filter"', 'id="mw-rules"', 'class="ampel__how"', 'class="motorway__counts"'];
    for (const mark of shared) expect(road?.html, mark).toContain(mark);
    for (const { path, html } of pages.get("exit") ?? []) {
      for (const mark of shared) expect(html.includes(mark), `${path}: ${mark}`).toBe(false);
      expect(all(html, ".motorway__exitnav a").map((a) => a.attrs["href"]), path).toContain("/de/autobahn/a7");
    }
  });
});

describe("the lead in every language", () => {
  it("is written in the language's own words, its holes the same in all", () => {
    type Words = { readonly [key: string]: string | Words };
    const leaves = (w: Words, at = ""): readonly (readonly [string, string])[] => Object.entries(w).flatMap(([k, v]) => (typeof v === "string" ? [[`${at}${k}`, v] as const] : leaves(v, `${at}${k}.`)));
    const holes = (s: string): readonly string[] => [...s.matchAll(/\{\w+\}/gu)].map((m) => m[0]).sort();
    const de = new Map(leaves(BLOCKS_COPY.de.lead));
    for (const lang of LIVE_LANGS) {
      for (const [key, words] of leaves(BLOCKS_COPY[lang].lead)) {
        expect(holes(words), `${lang} ${key}`).toEqual(holes(de.get(key) ?? ""));
        // a word both languages write alike ("Adresse") is one word: a sentence of more is never the German one
        if (lang !== "de" && words.split(/\s+/u).length > 2) expect(words, `${lang} ${key}`).not.toBe(de.get(key));
      }
    }
  });

  it("says nothing in German on another language's page but names", async () => {
    const kind = KINDS["exit"]!;
    const subject = kind.subjects[0]!;
    const german = new Set(Object.values(BLOCKS_COPY.de.lead).flatMap((v) => (typeof v === "string" ? [v] : Object.values(v))).flatMap((v) => v.toLowerCase().match(/\p{L}{5,}/gu) ?? []));
    for (const lang of LIVE_LANGS.filter((l) => l !== "de")) {
      const html = await (await site.answer(`[lang]/${kind.file}`, `/${lang}${subject.path}`, { lang, ...subject.params }, lang)).text();
      const lead = /<p class="lead pagelead">[\s\S]*?<\/p>/u.exec(html)?.[0] ?? "";
      const own = lead.replace(/<(a|span)\b[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/gu, " ").replace(/<[^>]*>/gu, " ");
      expect(own.trim(), lang).not.toBe("");
      const ownWords = new Set(Object.values(BLOCKS_COPY[lang].lead).flatMap((v) => (typeof v === "string" ? [v] : Object.values(v))).flatMap((v) => v.toLowerCase().match(/\p{L}{5,}/gu) ?? []));
      expect((own.toLowerCase().match(/\p{L}{5,}/gu) ?? []).filter((w) => german.has(w) && !ownWords.has(w)), lang).toEqual([]);
    }
  }, 120_000);
});
