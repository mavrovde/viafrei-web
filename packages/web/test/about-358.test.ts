/**
 * The page "About ViaFrei" in every language (viafrei-web#358): its own words, the counts of now, the operator by name
 * and mail, never his address, and a link to it from the foot of every page and from the imprint.
 */
import { readFileSync } from "node:fs";
import { all, first, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ABOUT } from "../src/about/words.js";
import { t } from "../src/i18n/index.js";
import { berlinMoment, intl } from "../src/shared/moments.js";
import { LIVE_LANGS, pathFor, type Lang } from "../src/site/pages.js";
import type * as SourceList from "../src/site/source-list.js";
import { CASES, startSitePages, type SitePages } from "./site-pages.js";

let site: SitePages;
let sources: typeof SourceList;
beforeAll(async () => {
  site = await startSitePages();
  sources = await site.module<typeof SourceList>("/src/site/source-list.ts");
}, 180_000);
afterAll(async () => {
  await site.close();
});

const page = async (lang: Lang): Promise<string> => (await site.answer("[lang]/about.astro", pathFor("about", lang), { lang }, lang)).text();
const mainText = (html: string): string => text(first(html, "main")!);
/** The answer of the sources with their newest times set: `hours` before now, null for none stated. */
const answered = (hours: readonly (number | null)[], now: number): void => {
  sources.holdSourceRows(sources.sourceRowsOf({ data: hours.map((h, i) => ({ family: `probe_${String(i)}`, attribution: `Probe ${String(i)}`, sourceUrl: "https://example.org/", shown: true, dataAsOf: h === null ? null : new Date(now - h * 3_600_000).toISOString() })), meta: {} }, null, 1));
};

describe("the words", () => {
  const values = (lang: Lang): readonly string[] => Object.values(ABOUT[lang]);
  it("state no figure but the day the time line speaks of", () => {
    for (const lang of LIVE_LANGS) for (const [key, said] of Object.entries(ABOUT[lang])) expect(said.replace(/\{\w+\}/gu, "").match(/\d+/gu) ?? [], `${lang} ${key}`).toEqual(key === "newest" ? ["24"] : []);
  });
  it("have in every language the slots of the German ones, and no text of another language", () => {
    const slots = (s: string): readonly string[] => [...s.matchAll(/\{\w+\}/gu)].map((m) => m[0]).sort();
    const german = values("de");
    for (const lang of LIVE_LANGS) expect(values(lang).map(slots), lang).toEqual(german.map(slots));
    const seen = new Map<string, Lang>();
    for (const lang of LIVE_LANGS) for (const said of values(lang)) {
      // a heading of one word may be the same word in two languages
      if (!said.includes(" ")) continue;
      expect(seen.get(said), `${lang}: ${said}`).toBeUndefined();
      seen.set(said, lang);
    }
  });
});

describe.each([...LIVE_LANGS])("the page in %s", (lang) => {
  it("says who runs the site, by name and mail, and nothing of an address", async () => {
    const html = await page(lang);
    const main = mainText(html);
    expect(text(first(html, "h1")!)).toBe(t(lang, "footer.about"));
    expect(main).toContain("Page Probe");
    expect(all(html, 'main a[href="mailto:probe@example.invalid"]')).toHaveLength(1);
    // the operator's facts of the imprint beyond that are not on the page, and not that one is missing
    for (const private_ of ["Probeweg 7", "00000 Probe"]) expect(html).not.toContain(private_);
    expect([...all(html, "main p"), ...all(html, "main h2")].map(text).join(" ")).not.toMatch(/\{\w+\}/u);
    for (const id of ["connect", "impressum"] as const) expect(all(html, `main a[href="${pathFor(id, lang)}"]`), id).toHaveLength(1);
    expect(all(html, `main a[href="${pathFor("connect", lang)}#sources"]`)).toHaveLength(1);
  });

  it("gives the time of the newest data and how many sources have some of the last day; without a time no line", async () => {
    const now = Date.now();
    answered([1, 23, 30, null, -5], now);
    const line = first(await page(lang), "#about-fresh");
    expect(text(line!)).toBe(ABOUT[lang].newest.replace("{t}", berlinMoment(lang, new Date(now - 3_600_000), new Date(now))).replace("{k}", intl(lang, 2)));
    answered([null], now);
    expect(first(await page(lang), "#about-fresh")).toBeNull();
    sources.holdSourceRows(null);
  });

  it("tells a machine the same: the person by name alone, answering for the site", async () => {
    const graph = (JSON.parse(text(first(await page(lang), 'script[type="application/ld+json"]')!)) as { "@graph": readonly Record<string, unknown>[] })["@graph"];
    const of = (type: string): Record<string, unknown> => graph.find((n) => n["@type"] === type) ?? {};
    expect(Object.keys(of("Person")).sort()).toEqual(["@id", "@type", "name"]);
    expect(of("Person")["name"]).toBe("Page Probe");
    expect(of("WebSite")["accountablePerson"]).toEqual({ "@id": of("Person")["@id"] });
    expect(of("AboutPage")["about"]).toEqual({ "@id": of("Organization")["@id"] });
    expect(of("BreadcrumbList")).not.toEqual({});
  });
});

describe("the way to it", () => {
  it.each(CASES.map((c) => [c.path, c] as const))("the foot of %s links it", async (_, c) => {
    const html = await (await site.answer(c.file, `/en${c.path}`, { lang: "en", ...c.params }, "en")).text();
    // on the page itself the choice of a language leads there as well
    expect(all(html, `footer a[href="${pathFor("about", "en")}"]`).filter((a) => a.attrs["hreflang"] === undefined).map(text)).toEqual([t("en", "footer.about")]);
  }, 60_000);

  it("the imprint links it, in German and in a translation", async () => {
    for (const [lang, file] of [["de", "impressum.astro"], ["fr", "[lang]/impressum.astro"]] as const) {
      const html = await (await site.answer(file, pathFor("impressum", lang), { lang }, lang)).text();
      expect(all(html, `main p a[href="${pathFor("about", lang)}"]`), lang).toHaveLength(1);
      // beside the legal text, whose words are pinned
      expect(all(html, `article a[href="${pathFor("about", lang)}"]`), lang).toHaveLength(0);
    }
  });

  it("the page map's list of addresses names it", () => {
    const listed = readFileSync(new URL("../../../scripts/site-pages.txt", import.meta.url), "utf8").split("\n").map((l) => l.split(/\s+/u)[0]);
    for (const lang of LIVE_LANGS) expect(listed).toContain(pathFor("about", lang));
  });
});
