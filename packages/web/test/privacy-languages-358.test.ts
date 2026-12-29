/**
 * The translated legal texts against the binding German ones (viafrei-web#358). A translation says what the German text
 * says: the privacy notice has in every language the same blocks under the same conditions, the same slots, links, names
 * of what is stored and figures, text by text; the imprint has every line in every language and prints the same facts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { all, first, text, type El } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AUTHORITY_FALLBACK } from "../src/lib/identity.js";
import { IMPRINT } from "../src/legal/imprint.js";
import { TERMS } from "../src/legal/terms.js";
import { privacyWords } from "../src/legal/privacy-words.js";
import { LIVE_LANGS, pathFor, type Lang } from "../src/site/pages.js";
import { noticeOf } from "./privacy-notice.js";
import { startSitePages, type SitePages } from "./site-pages.js";

const DIR = fileURLToPath(new URL("../src/legal/privacy/", import.meta.url));
const files = (dir: string): readonly string[] => readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
type Json = string | readonly Json[] | { readonly [k: string]: Json };
/** Every text of a file with the way to it (its block, its form, its place in a list); ids and conditions stand in the way. */
function textsOf(x: Json, way = ""): readonly (readonly [string, string])[] {
  if (typeof x === "string") return [[way, x]];
  if (Array.isArray(x)) return (x as readonly Json[]).flatMap((y, i) => textsOf(y, `${way}/${String(i)}`));
  const block = x as { readonly [k: string]: Json };
  const mark = ["id", "when"].flatMap((k) => (block[k] === undefined ? [] : [`${k}=${JSON.stringify(block[k])}`])).join(",");
  return Object.entries(block).flatMap(([k, v]) => (k === "id" || k === "when" ? [] : textsOf(v, `${way}[${mark}]/${k}`)));
}
const read = (f: string): readonly (readonly [string, string])[] => textsOf(JSON.parse(readFileSync(`${DIR}${f}`, "utf8")) as Json);

/** The translation's own words for what is the same thing: a page of ours or a source's in the language, a cookie's placeholder. */
const SAME = (s: string): string => s.replace(/\/[a-z]{2}\/(?=autobahn|place|station)/gu, "/de/").replace(/com\/[a-z-]+\/privacystatement/gu, "com/de-de/privacystatement").replace(/&lt;container ID&gt;/gu, "&lt;Container-ID&gt;");
/** German writes one day with a figure for the month; a translation names the month. */
const DAY = (s: string): string => s.replace(/18\.11\./gu, "18 ");
const found = (s: string, re: RegExp): readonly string[] => [...s.matchAll(re)].map((m) => m[1] ?? m[0]).sort();
/** What a translation may not change: the slots, the links and ids, the names of what is stored, and the figures. */
const kept = (s: string) => ({
  slots: found(s, /\{\w+\}/gu),
  links: found(s, /(?:href|id)="([^"]*)"/gu),
  names: found(s, /<code>(.*?)<\/code>/gu),
  figures: found(s.replace(/<[^>]*>/gu, " "), /\d+/gu),
});

const TRANSLATED: readonly Lang[] = LIVE_LANGS.filter((l) => l !== "de");
/** German words that no other language of the site has. */
const GERMAN = /DSGVO|(?<!\p{L})(?:und|nicht|oder|wird|eine)(?!\p{L})/u;

/** The body whose price data the notice names, by its German name beside the translation: in the section on a place and in the one on reads at a request. */
const FUEL_BODY = Array.from({ length: 2 }, () => "Markttransparenzstelle für Kraftstoffe");

describe.each(TRANSLATED)("the privacy notice in %s", (lang) => {
  it("has the German files, each with the same texts under the same ids and conditions", () => {
    expect(files(`${DIR}${lang}`)).toEqual(files(DIR));
    // the page's own file alone says more: that it is a translation
    for (const f of files(DIR)) expect(read(`${lang}/${f}`).map(([way]) => way).filter((w) => !w.includes("/binding")), f).toEqual(read(f).map(([way]) => way));
  });

  it("every text keeps the slots, links, stored names and figures of the German one, and is translated", () => {
    for (const f of files(DIR)) {
      const translated = new Map(read(`${lang}/${f}`));
      for (const [way, german] of read(f)) {
        const said = translated.get(way) ?? "";
        expect(kept(SAME(said)), `${f} ${way}`).toEqual(kept(DAY(german)));
        // a heading may be the same words in both
        if (/^\S+(?: \S+){3}/u.test(german)) expect(said, `${f} ${way}`).not.toBe(german);
        expect(said, `${f} ${way}`).not.toMatch(GERMAN);
      }
    }
  });

  it("names the German text as binding in the words of the imprint and the terms, and prints it at its top", () => {
    const { page } = privacyWords(lang);
    expect([page.binding, page.bindingLink, page.addressPending]).toEqual([TERMS[lang].binding, TERMS[lang].bindingLink, IMPRINT[lang].addressPending]);
  });

  it("links the imprint in its language, and marks as German the names of German bodies alone: the source of the fuel prices, once in each section that names it, and an authority that has a name", () => {
    const html = noticeOf({ lang, imprintHref: pathFor("impressum", lang) });
    expect(all(html, `a[href="${pathFor("impressum", lang)}"]`)).toHaveLength(1);
    expect(all(html, '[lang="de"]').map(text)).toEqual([...FUEL_BODY, "die Behörde"]);
  });

  it("marks no authority as German while none is named and the address follows", () => {
    const html = noticeOf({ lang, id: { authority: AUTHORITY_FALLBACK, addressPending: true, street: "", city: "" } });
    expect(all(html, "em").map(text)[0]).toBe(`${IMPRINT[lang].addressPending}.`);
    expect([html.includes(AUTHORITY_FALLBACK), all(html, '[lang="de"]').map(text)]).toEqual([false, FUEL_BODY]);
  });
});

describe("the binding German notice", () => {
  it("says the fallback's own words while no authority is named", () => {
    const german = noticeOf({ id: { authority: AUTHORITY_FALLBACK, addressPending: true, street: "", city: "" } });
    expect(german).toContain(`Zuständig ist ${AUTHORITY_FALLBACK}; Sie können`);
    expect(all(german, "em").map(text)[0]).toBe(`${IMPRINT.de.addressPending}.`);
    expect(privacyWords("de").page.binding).toBeUndefined();
  });
  it("is one file for each section, and there is no notice in a language the site does not have", () => {
    const dirs = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
    expect(dirs).toEqual([...TRANSLATED].sort());
  });
});

const FACTS = { IMPRESSUM_NAME: "Erika Mustermann", IMPRESSUM_STREET: "Musterweg 1", IMPRESSUM_CITY: "12345 Musterstadt", IMPRESSUM_EMAIL: "kontakt@example.org", IMPRESSUM_PHONE: "+49 30 000000", IMPRESSUM_VAT_ID: "DE000000000" };
let site: SitePages;
const before = Object.fromEntries(Object.keys(FACTS).map((k) => [k, process.env[k]]));
beforeAll(async () => {
  site = await startSitePages();
}, 180_000);
afterAll(async () => {
  await site.close();
  for (const [k, v] of Object.entries(before)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
/** The imprint's text as its page prints it, for these facts of the operator. */
async function imprint(lang: Lang, facts: Partial<typeof FACTS> = FACTS): Promise<El> {
  for (const k of Object.keys(FACTS)) delete process.env[k];
  Object.assign(process.env, facts);
  const r = await site.answer(lang === "de" ? "impressum.astro" : "[lang]/impressum.astro", pathFor("impressum", lang), { lang }, lang);
  const article = first(await r.text(), "article");
  if (article === null) throw new Error(`no imprint in ${lang}: ${String(r.status)}`);
  return article;
}
describe("the imprint", () => {
  it("has the same lines in every language, none left German, and names the binding text as the terms do", () => {
    const { de } = IMPRINT;
    for (const lang of LIVE_LANGS.filter((l) => l !== "de")) {
      const x = IMPRINT[lang];
      expect(Object.keys(x), lang).toEqual(Object.keys(de));
      expect([x.binding, x.bindingLink], lang).toEqual([TERMS[lang].binding, TERMS[lang].bindingLink]);
      for (const k of ["offer", "vatLine", "responsible", "disputes", "disputesText", "privacyText", "privacyLink", "addressPending"] as const) expect(x[k], `${lang} ${k}`).not.toBe(de[k]);
      expect([x.offer.includes("DDG"), x.vatLine.includes("UStG"), x.responsible.includes("MStV"), x.privacyText.includes("{link}")], lang).toEqual([true, true, true, true]);
    }
  });

  it.each(LIVE_LANGS)("%s: every fact of the operator, and the links to the privacy notice and the binding text", async (lang) => {
    const html = await imprint(lang);
    const said = text(html);
    for (const fact of Object.values(FACTS)) expect(said, fact).toContain(fact);
    expect(said).not.toMatch(/[{}]|null|undefined/u);
    expect(html.attrs["lang"]).toBe(lang);
    expect(all(html, `a[href="${pathFor("datenschutz", lang)}"]`).map(text)).toEqual([IMPRINT[lang].privacyLink]);
    expect(all(html, 'a[hreflang="de"]').map((e) => e.attrs["href"])).toEqual(lang === "de" ? [] : ["/impressum"]);
    // the first page rendered compiles every module it needs
  }, 120_000);

  it("says in the page's language that the address follows, in both places, and prints no line for a fact that is not there", async () => {
    const html = await imprint("uk", { IMPRESSUM_NAME: FACTS.IMPRESSUM_NAME, IMPRESSUM_EMAIL: FACTS.IMPRESSUM_EMAIL, IMPRESSUM_STREET: "[Straße folgt]", IMPRESSUM_CITY: "[Ort folgt]" });
    expect(all(html, "em").map(text)).toEqual([`${IMPRINT.uk.addressPending}.`, IMPRINT.uk.addressPending]);
    expect(text(html)).not.toMatch(/folgt|\[/u);
    expect(all(html, "h2").map(text)).not.toContain(IMPRINT.uk.vat);
    expect(all(html, "p").map(text).filter((p) => p.startsWith(IMPRINT.uk.phone))).toEqual([]);
  }, 120_000);
});
