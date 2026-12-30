/** The credits of a page once, at its foot, by the licence of each (data-steward 2026-12-30; viafrei-web#358). */
import { all, first, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sourcesFoot } from "../src/blocks/common.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { pageCreditsSlot } from "../src/lib/page-credits.js";
import { type Attribution, metaOf, type NowMeta } from "../src/shared/answer-meta.js";
import { creditsOf } from "../src/shared/credit-lines.js";
import { oncePerPage } from "../src/shared/licence-class.js";
import { CASES, type SitePages, startSitePages } from "./site-pages.js";

const source = (family: string, licence: string, o: Partial<Attribution> = {}): Attribution => ({
  family, domain: "x", publisher: family, text: `Daten: ${family}, ${licence}`, licence, licenceUrl: "https://example.org/licence", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: `https://example.org/${family}`, ...o,
});
const OSM = source("osm", "ODbL 1.0", { text: "OSM-Standortdaten: © OpenStreetMap-Mitwirkende, ODbL 1.0", shareAlike: true });
const TOWN = source("Stadt Muster", "CC BY 4.0");
const NEW = source("Kreis Neu", "Musterlizenz 1.0");
const NOTED = source("Amt Hinweis", "dl-de/by-2-0");
const metaWith = (list: readonly Attribution[]): NowMeta =>
  metaOf({ requestId: "r", generatedAt: "2026-12-30T00:00:00Z", language: "de", asOf: null, attribution: list, notes: { condition: ["Ohne Gewähr."], purpose: [] }, notesByFamily: { [NOTED.family]: { condition: ["Ohne Gewähr."], purpose: [] } }, warnings: [] }) ?? expect.fail("no meta");
const card = (id: string, list: readonly Attribution[], overview = false): string => `<section id="${id}">${sourcesFoot("de", creditsOf({ lang: "de", meta: metaWith(list) }, list), "", overview)}</section>`;
const DOC = (body: string): string => `<!doctype html><html><body><main>${body}${pageCreditsSlot("Quellen und Lizenzen")}</main></body></html>`;
const leaves = (html: string, step = html.length): string => {
  const r = pageRewriter({ before: (x) => x, after: (x) => x });
  let out = "";
  for (let i = 0; i < html.length; i += step) out += r.push(html.slice(i, i + step));
  return out + r.end();
};

describe("the credits of a page", () => {
  const html = DOC(card("a", [TOWN, OSM, NEW, NOTED]) + card("b", [OSM, TOWN]) + card("c", [TOWN, NEW], true));
  const page = leaves(html);
  const lines = (sel: string): string[] => all(page, `${sel} p.credit`).map((e) => text(e));

  it("a line whose licence fixes no place stands once, whole, in the foot's list; the blocks name its publisher and link there", () => {
    expect(page.split(TOWN.text).length - 1).toBe(1);
    expect(lines("#page-sources").some((x) => x.startsWith(TOWN.text))).toBe(true);
    for (const id of ["a", "b"]) {
      expect(text(first(page, `#${id} .sources__line a`)!)).toContain("Stadt Muster");
      expect(first(page, `#${id} .sources__line a`)!.attrs["href"]).toBe("#page-sources");
    }
    expect(all(page, "details.sources")).toHaveLength(1);
  });
  it("a line of another licence, of one nobody has ruled on, or with a condition stays in view at the data", () => {
    expect(lines("#a").some((x) => x.includes("Musterlizenz"))).toBe(true);
    expect(lines("#a").some((x) => x.includes("Ohne Gewähr."))).toBe(true);
    expect(lines("#c").some((x) => x.includes("Musterlizenz"))).toBe(true);
  });
  it("the Open Database License's line is whole at the first block and short, both links kept, at the next", () => {
    expect(lines("#a").some((x) => x.startsWith(OSM.text))).toBe(true);
    expect(lines("#b")).toEqual(["© OpenStreetMap-Mitwirkende, ODbL"]);
    expect(all(page, "#b p.credit a").map((e) => e.attrs["href"])).toEqual([OSM.sourceUrl, OSM.licenceUrl]);
  });
  it("the licence of our adapted figures stands with the source it speaks of", () => {
    const list = first(page, "#page-sources")!;
    const own = text(list);
    expect(own.indexOf("Unsere Auswertung daraus")).toBeGreaterThan(own.indexOf(OSM.text));
    expect(own.slice(own.indexOf(OSM.text), own.indexOf("Unsere Auswertung daraus"))).not.toContain("Daten:");
  });
  it("a lamp or a count made of many sources names them in the list alone", () => {
    expect(text(first(page, "#c .sources__line")!)).toBe("Quellen dieser Übersicht");
  });
  it("leaves the same however the render cut its pieces", () => {
    for (const step of [1, 7, 64, 1000]) expect(leaves(html, step), String(step)).toBe(page);
  });
  it("a part loaded into a page keeps its lines, and a page without any has no list", () => {
    const part = card("a", [TOWN, OSM]);
    expect(leaves(part)).toBe(part);
    expect(leaves(DOC("<p>x</p>"))).toBe("<!doctype html><html><body><main><p>x</p></main></body></html>");
  });
  it("knows a licence by its name, and no other", () => {
    expect(["CC BY 4.0", "dl-de/by-2-0", "CC BY-SA"].every(oncePerPage)).toBe(true);
    expect(["ODbL 1.0", "GeoNutzV", "CC BY 3.0 DE", "Nutzungsbedingungen Toll Collect SID 1.0", "Musterlizenz 1.0", ""].some(oncePerPage)).toBe(false);
  });
});

describe("every kind of page", () => {
  let site: SitePages;
  beforeAll(async () => {
    site = await startSitePages();
  }, 60_000);
  afterAll(async () => site.close());
  it.each(CASES.filter((c) => c.legal !== true))("$path says each line of its list once, and every link of a block finds it", async (c) => {
    const html = await (await site.answer(c.file, `/de${c.path}`, { lang: "de", ...c.params }, "de")).text();
    expect(html).not.toContain("<!--page-credits");
    // no line of a fold is lost on the way: each is in the page as it leaves
    const own = await (await site.answer(c.file, `/de${c.path}`, { lang: "de", ...c.params }, "de", { asRendered: true })).text();
    const flat = (e: Parameters<typeof text>[0]): string => text(e).replace(/\s+/gu, " ").trim();
    const left = new Set([...all(html, "p"), ...all(html, "li")].map((e) => flat(e)));
    const folded = all(own, "details.sources").flatMap((d) => [...all(d, "p"), ...all(d, "li")]).map((e) => flat(e).replace(/ · Rechtliches zur Quelle/u, ""));
    const kept = [...left].map((x) => x.replace(/ · Rechtliches zur Quelle/u, ""));
    expect(folded.filter((x) => !kept.includes(x))).toEqual([]);
    const links = all(html, 'a[href="#page-sources"]').length;
    const lists = all(html, "#page-sources");
    expect(lists).toHaveLength(links > 0 ? 1 : 0);
    const said = all(html, "#page-sources p.credit").map((e) => text(e));
    expect(said.filter((x, k) => said.indexOf(x) !== k)).toEqual([]);
  });
});
