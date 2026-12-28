/**
 * An address with a query is never a page of its own for a search engine (viafrei-web#358): whatever the query says, a
 * tracking word or a page's own filter, the page names ONE canonical, the clean address. Every page file of the site
 * is rendered in several languages over the API's stand-in (loopback, no database, no provider); a new page file
 * without a case here is named.
 */
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { all } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { textLang } from "../src/i18n/original.js";
import { SITE_ORIGIN } from "../src/site/endpoints.js";
import { PAGES as MAP, pathFor } from "../src/site/pages.js";
import { CASES, NO_PAGE, ROOT_CASES, startSitePages, type SitePages } from "./site-pages.js";

const PAGES = fileURLToPath(new URL("../src/pages", import.meta.url));
const LANGS = ["de", "en", "uk", "el"] as const;
/** What a link from elsewhere, or an old one of ours, adds to an address. */
const FOREIGN = "utm_source=x&setlang=1";

let site: SitePages;
beforeAll(async () => {
  site = await startSitePages();
}, 180_000);
afterAll(() => site.close());

type Read = { readonly status: number; readonly canonicals: readonly unknown[]; readonly location: string | null };
/** What a search engine reads of an address: the answer's status, every canonical in it, and where it leads. */
async function read(file: string, address: string, params: Readonly<Record<string, string>>, lang: string): Promise<Read> {
  const r = await site.answer(file, address, params, lang);
  return { status: r.status, canonicals: all(await r.text(), 'link[rel="canonical"]').map((e) => e.attrs["href"]), location: r.headers.get("location") };
}
/** The address a legal page names: its own, or the German text's it shows (`canonical-lang-358.test.ts`); null for no legal page. */
function legalPath(path: string, lang: (typeof LANGS)[number]): string | null {
  const page = MAP.find((p) => p.legal && p.slug === path);
  return page === undefined ? null : pathFor(page.id, textLang(page.id, lang));
}
const page = (canonical: string): Read => ({ status: 200, canonicals: [`${SITE_ORIGIN}${canonical}`], location: null });

describe("an address with a query", () => {
  it("is checked here for every page file of the site", () => {
    const files = readdirSync(PAGES, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".astro"));
    expect(files.sort()).toEqual([...new Set([...CASES.map((c) => c.file), ...ROOT_CASES.map((c) => c.file), ...NO_PAGE])].sort());
  });

  it.each(CASES.map((c) => [c.path === "" ? "the home page" : c.path, c] as const))("%s: one canonical, the clean address, in every language read", async (_, c) => {
    for (const lang of LANGS.filter((l) => l !== "de" || c.legal !== true)) {
      const clean = `/${lang}${c.path}`;
      const at = (query: string): Promise<Read> => read(c.file, `${clean}?${query}`, { ...c.params, lang }, lang);
      expect(await at(FOREIGN), clean).toEqual(c.away === true ? { status: 301, canonicals: [], location: clean } : page(legalPath(c.path, lang) ?? clean));
      if (c.own !== undefined) expect(await at(c.own), `${clean}?${c.own}`).toEqual(page(clean));
    }
  }, 120_000);

  it.each(ROOT_CASES.map((c) => [c.path, c] as const))("%s: one canonical, without the query", async (_, c) => {
    expect(await read(c.file, `${c.path}?${FOREIGN}`, {}, "de")).toEqual(page(c.canonical));
  }, 60_000);
});
