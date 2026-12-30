/**
 * Copy or translation, page by page (viafrei-web#358): every kind of page (`CASES`, held by `canonical-query-358.test.ts` to
 * be every page file) is rendered whole in every language over the API's stand-in, and what it says decides what its head
 * must say. A page whose text is still German names the German page as its original and no alternate; a translated page
 * names itself, the other translations and German, and each of them names it back: all of them answer 200 and may be
 * indexed. The sitemaps list exactly the pages that name themselves, but none of a single site or stop.
 */
import { all, first, parse, text, type El, type Node } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isCopy, isTranslated, translatedShare, type PagePart } from "../src/i18n/original.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { LIVE_LANGS, PAGES, pathFor, type Lang } from "../src/site/pages.js";
import { sitemapXml } from "../src/pages/sitemap.xml.js";
import { SINGLE_SITE, sitemapFiles } from "./sitemap-files.js";
import { CASES, startSitePages, type SitePages } from "./site-pages.js";

const OTHERS: readonly Lang[] = LIVE_LANGS.filter((l) => l !== "de");
const SILENT = new Set(["script", "style", "svg", "code", "pre"]);
/** What stands in every language as it is: a name (`translate="no"`), and the credits the sources ask for word by word. */
const asItIs = (e: El): boolean => e.attrs["translate"] === "no" || /(?:^|\s)(?:credit|sources|qa-answer__credits)/u.test(e.attrs["class"] ?? "");

type Said = { readonly text: string; readonly lang: string };
/** The pieces of text of a page's title and main part, each with the language it is marked as. */
function saidOf(html: string, lang: Lang): readonly Said[] {
  const out: Said[] = [];
  const walk = (n: Node, within: string): void => {
    if (!("tag" in n)) {
      const words = n.text.replace(/\s+/gu, " ").trim();
      if (words !== "") out.push({ text: words, lang: within });
      return;
    }
    if (SILENT.has(n.tag) || asItIs(n)) return;
    for (const x of n.children) walk(x, n.attrs["lang"] ?? within);
  };
  const { root } = parse(html);
  for (const e of [first(root, "title"), first(root, "main")]) if (e !== null) walk(e, lang);
  return out;
}
/** German: marked so, or word for word what the German page says. */
const partsOf = (page: readonly Said[], german: ReadonlySet<string>): readonly PagePart[] => page.map((s) => ({ text: s.text, german: s.lang.startsWith("de") || german.has(s.text) }));

type Head = { readonly canonical: readonly unknown[]; readonly card: readonly unknown[]; readonly alternates: Readonly<Record<string, unknown>>; readonly menu: number };
const headOf = (html: string): Head => ({
  canonical: all(html, 'link[rel="canonical"]').map((e) => e.attrs["href"]),
  card: all(html, 'meta[property="og:url"]').map((e) => e.attrs["content"]),
  alternates: Object.fromEntries(all(html, 'link[rel="alternate"][hreflang]').map((e) => [String(e.attrs["hreflang"]), e.attrs["href"]])),
  menu: new Set(all(html, ".langs a[hreflang]").map((e) => e.attrs["hreflang"])).size,
});

let site: SitePages;
/** Every page address the sitemaps list, over the same stand-in. */
let listed: ReadonlySet<string>;
beforeAll(async () => {
  site = await startSitePages();
  listed = new Set((await sitemapFiles()).filter((f) => !f.index).flatMap((f) => f.names));
}, 180_000);
afterAll(() => site.close());

type Case = (typeof CASES)[number];
/** The address of a kind of page in a language: the German legal texts stand at the root. */
const pathOf = (c: Case, l: Lang): string => (l === "de" && c.legal === true ? c.path : `/${l}${c.path}`);
async function rendered(c: Case, l: Lang): Promise<string> {
  const r = await site.answer(l === "de" && c.legal === true ? c.file.replace("[lang]/", "") : c.file, pathOf(c, l), { ...c.params, lang: l }, l);
  if (r.status !== 200) throw new Error(`${pathOf(c, l)}: ${String(r.status)}`);
  return r.text();
}
/** The map's page a case is, or null for the pages of a place, a road, a station. */
const mapPage = (c: Case) => (c.params === undefined ? (PAGES.find((p) => p.slug === c.path && p.id !== "404")?.id ?? null) : null);

describe("a page in another language: a copy of the German one, or a translation", () => {
  it.each(CASES.map((c) => [c.path === "" ? "the home page" : c.path, c] as const))("%s: its head says what its text is, in all 22 languages", async (_, c) => {
    const pages = new Map<Lang, string>();
    for (const l of LIVE_LANGS) pages.set(l, await rendered(c, l));
    const html = (l: Lang): string => pages.get(l) ?? "";
    const german = new Set(saidOf(html("de"), "de").map((s) => s.text));
    const page = mapPage(c);
    const copies = OTHERS.filter((l) => !isTranslated(partsOf(saidOf(html(l), l), german)));

    expect(copies, "the list in i18n/original.ts").toEqual(OTHERS.filter((l) => page !== null && isCopy(page, l)));
    const at = (l: Lang): string => `${SITE_ORIGIN}${pathOf(c, l)}`;
    const translated = LIVE_LANGS.filter((l) => !copies.includes(l));
    const alternates = { ...Object.fromEntries(translated.map((l) => [l, at(l)])), "x-default": at("de") };
    for (const l of LIVE_LANGS) {
      const copy = copies.includes(l);
      const names = at(copy ? "de" : l);
      expect(headOf(html(l)), l).toEqual({ canonical: [names], card: [names], alternates: copy ? {} : alternates, menu: LIVE_LANGS.length });
      // no language is kept out of the index: a copy says where the original stands, and that is all
      const closed = all(html(l), 'meta[name="robots"]').some((e) => /noindex/u.test(String(e.attrs["content"])));
      expect(closed, l).toBe(c.path === "/search");
      expect(listed.has(at(l)), `${at(l)} in a sitemap`).toBe(!copy && !closed && !SINGLE_SITE.test(new URL(at(l)).pathname));
    }
  }, 240_000);

  it("the languages have valid codes", () => {
    // ISO 639-1 as hreflang takes it: a code the runtime's language data knows by a name of its own
    const names = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
    for (const l of LIVE_LANGS) expect([l, /^[a-z]{2}$/u.test(l), names.of(l) !== undefined]).toEqual([l, true, true]);
  });

  it("every page is written in all languages today; one that is not names the German page, and its translations leave it out", async () => {
    expect(PAGES.flatMap((p) => LIVE_LANGS.filter((l) => isCopy(p.id, l)).map((l) => `${p.id} ${l}`))).toEqual([]);
    const c = CASES.find((x) => x.path === "/examples");
    if (c === undefined) throw new Error("no page to plant a missing translation on");
    const textIn = await site.textIn();
    textIn.examples = ["de", "en"];
    try {
      const at = (l: Lang): string => `${SITE_ORIGIN}${pathOf(c, l)}`;
      expect(headOf(await rendered(c, "fr"))).toEqual({ canonical: [at("de")], card: [at("de")], alternates: {}, menu: LIVE_LANGS.length });
      expect(headOf(await rendered(c, "en"))).toEqual({ canonical: [at("en")], card: [at("en")], alternates: { de: at("de"), en: at("en"), "x-default": at("de") }, menu: LIVE_LANGS.length });
    } finally {
      delete textIn.examples;
    }
  });

  it("the page sitemap lists every page in every language, but no copy", () => {
    const listed = all(sitemapXml(), "loc").map((e) => text(e));
    expect(listed).toEqual(PAGES.filter((p) => p.id !== "404").flatMap((p) => LIVE_LANGS.filter((l) => !isCopy(p.id, l)).map((l) => `${SITE_ORIGIN}${pathFor(p.id, l)}`)));
  });
});

describe("the share that is translated", () => {
  const part = (words: string, german = false): PagePart => ({ text: words, german });
  it("is counted by the length of the text, spaces once", () => {
    expect(translatedShare([part("abc"), part("d", true)])).toBe(0.75);
    expect(translatedShare([part("a \n  b"), part("cde", true)])).toBe(0.5);
  });
  it("leaves out what has no word in it: a time, a number, a sign", () => {
    expect(translatedShare([part("abcd"), part("12:30 · 4711", true)])).toBe(1);
    expect(translatedShare([part("12:30"), part("abcd", true)])).toBe(0);
  });
  it("a page that says nothing in words is no copy", () => {
    expect(translatedShare([])).toBe(1);
    expect(isTranslated([part("42", true)])).toBe(true);
  });
  it("a page is a translation from eight tenths on", () => {
    expect(isTranslated([part("abcdefgh"), part("ij", true)])).toBe(true);
    expect(isTranslated([part("abcdefg"), part("hij", true)])).toBe(false);
  });
});
