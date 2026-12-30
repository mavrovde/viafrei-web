/**
 * The owner's rule on every card of every kind of page, in every language (2026-12-30): a card that shows sourced data ends
 * with exactly one closed line of sources, nothing of a credit stands outside it, nothing is said twice, no name a licence
 * wants seen is left out without the number that says so, and nothing the blocks credited is lost on the way there. The line
 * with its names is two rows of a phone 360 px wide at most, on every card, and names nobody who was only asked.
 *
 * Each page is rendered as the site renders it, before its cards' credits are gathered, and then sent through the rewrite
 * every answer passes (`lib/html-stream.ts`), so that both sides can be held against each other.
 */
import { shortSource, textOf } from "@viafrei/design";
import { all, type El, first, parse, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { creditsIn, fits } from "../src/lib/sources-line.js";
import { inViewOf, mustStand, mustStandInMade, shortestOf } from "../src/shared/licence-class.js";
import { AT_FIGURE, cautionsOf } from "../src/shared/note-kinds.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { CASES, type SitePages, startSitePages } from "./site-pages.js";

const CARD = "article, .pcard, .tile, .pagefirst, .qa-answer";
/** A phone's column in the caption's size: characters a line holds (358 px at 6.4 px a character). */
const PHONE_CHARS = 56;
const words = (x: string | El | null): string => (x === null ? "" : typeof x === "string" ? textOf(x) : text(x)).replace(/\s+/gu, " ").trim();
const rewritten = (html: string): string => {
  const r = pageRewriter({ before: (x) => x, after: (x) => x });
  return r.push(html) + r.end();
};
/** A credit's words without its notes, its links' labels and the marks between them. */
const lineOf = (credit: string): string => words(credit.replace(/(?:<br>| )?<span class="(?:credit__(?:note|condition)|stpage__stand)[\s\S]*$/u, "").replace(/ · <a class="credit__(?:licence|entry)[\s\S]*?<\/a>/gu, ""));
const elementsOf = (credits: string): readonly string[] => credits.match(/<(p|li)\b[\s\S]*?<\/\1>/gu) ?? [];

let site: SitePages;
beforeAll(async () => {
  site = await startSitePages();
});
afterAll(async () => site.close());

/** The kinds of card seen with a line, by id or class. */
const kinds = new Set<string>();

/** Every example answer has its own credit where its block writes it; gathered into its card's line it can no longer be told apart. */
describe("each example answer", () => {
  it.each(LIVE_LANGS.flatMap((lang) => CASES.filter((c) => ["", "/examples", "/connect"].includes(c.path)).map((c) => [`/${lang}${c.path}`, lang, c] as const)))("%s: is credited itself", async (at, lang, c) => {
    const raw = await (await site.answer(c.file, at, { lang, ...c.params }, lang, { asRendered: true })).text();
    // the live fuel answer comes with its credit when it is asked (`example-fuel-13.test.ts`)
    const answers = all(raw, ".qa-answer").filter((a) => !(a.attrs["class"] ?? "").includes("qa-answer--live"));
    expect(answers.length).toBeGreaterThanOrEqual(5);
    expect(answers.filter((a) => all(a, ".credit").length === 0).map((a) => words(a).slice(0, 120))).toEqual([]);
  }, 60_000);
});

it("a page whose one card names the publisher's own notice has no second line for it", async () => {
  const html = rewritten(await (await site.answer("[lang]/fuel.astro", "/de/fuel", { lang: "de" }, "de", { asRendered: true })).text());
  expect(all(html, ".sources__view").map(words)).toEqual(["Tankerkönig.de (MTS-K) · © BKG (2026) dl-de/by-2-0"]);
});

describe.each(LIVE_LANGS)("the cards of every page, %s", (lang) => {
  it("each end in one closed line that holds what the blocks credited, two rows high", async () => {
    const copy = BLOCKS_COPY[lang].sources;
    let folded = 0;
    for (const c of CASES) {
      if (c.legal === true) continue;
      const raw = await (await site.answer(c.file, `/${lang}${c.path}`, { lang, ...c.params }, lang, { asRendered: true })).text();
      const html = rewritten(raw);
      const at = `/${lang}${c.path}`;
      expect(unnamed(raw), `${at}: a source with a row or a figure shown, whose class asks for its name in view`).toEqual([]);
      // the label of a licence is a link to its text
      for (const v of all(html, ".sources__view")) {
        const linked = all(v, "a").filter((a) => words(a) === "ODbL");
        expect(linked.length, `${at}: ${words(v)}`).toBe(words(v).split("(ODbL)").length - 1);
        expect(linked.every((a) => (a.attrs["href"] ?? "").includes("opendatacommons.org/licenses/odbl")), at).toBe(true);
      }
      // no Toll Collect SID row or figure but in the one block that opens with its notice (`sidFiguresHtml`)
      expect(elementsOf(creditsIn(raw)).filter((x) => !x.includes(" data-overview") && /\bSID\b/u.test(lineOf(x))), at).toEqual([]);
      const { root } = parse(html);
      const lines = all(root, ".sources__line");
      const shown = shownLines(root);
      // the page's own: its last, and the lists of its sources
      const own = new Set([...all(root, "#station-sources, #sources").flatMap((x) => all(x, ".sources__line")), ...(html.includes("</footer></main>") ? lines.slice(-1) : [])]);
      // a tile that is one closed fold shows that fold's line alone (its room below the line is a browser test's)
      for (const t of all(root, ".tile")) {
        const parts = t.children.filter((x): x is El => typeof x !== "string" && "tag" in x);
        if (parts[0]?.tag === "details" && !("open" in parts[0].attrs)) {
          folded++;
          expect(parts.map((x) => x.tag), `${at} ${t.attrs["id"] ?? ""}`).toEqual(["details"]);
        }
      }
      // no credit outside a line
      const listed = lines.flatMap((l) => all(l, ".sources__list").flatMap((x) => all(x, "p")));
      const outside = html.replace(/<footer class="sources__line"[\s\S]*?<\/footer>/gu, "");
      expect(creditsIn(outside), at).toBe("");
      // nor a source's note in a card's own text, longer than three rows (the kinds are read in German and English); an example answer, our words about it and a news entry say what they say, and the speed cameras' notice on use stays in view (data-steward)
      if ((lang === "de" || lang === "en") && c.path !== "/news")
        for (const card of all(outside, CARD)) {
          const said = new Set([...all(card, ".qa-answer__text"), ...all(card, ".answer__talk p"), ...all(card, ".answer__note"), ...all(card, ".pcard__notice")].map((p) => words(p)));
          const open = all(card, "p").filter((p) => !said.has(words(p))).map((p) => words(p)).filter((x) => x.length > 3 * PHONE_CHARS && (cautionsOf(x)?.length ?? 0) > 0);
          expect(open, `${at} ${card.attrs["id"] ?? ""}`).toEqual([]);
        }
      // nothing credited is lost, and no licence or offer sentence
      const held = listed.map((p) => words(p)).join("\n");
      for (const credit of elementsOf(creditsIn(raw))) {
        const line = lineOf(credit);
        if (line !== "" && !held.includes(line)) expect(held, at).toContain(line);
      }
      // a name stands in view for its licence or its note alone, never because the page did not say which licence it is under
      const credited = elementsOf(creditsIn(raw)).filter((x) => / class="credit[ "]/u.test(x)).map((x) => ({ name: shortSource(lineOf(x)), asked: x.includes('class="credit__note"') || x.includes("credit__condition") || inViewOf(/ data-lic="([^"]*)"/u.exec(x)?.[1] ?? null, lineOf(x)).form !== "inside" }));
      const asked = new Set(credited.filter((x) => x.asked).map((x) => x.name));
      const free = credited.filter((x) => !asked.has(x.name)).map((x) => x.name);
      const parts = lines.flatMap((l) => words(first(l, ".sources__view")).split(" · "));
      expect(parts.filter((x) => free.includes(x)), at).toEqual([]);
      // nor one of a source that was only asked: a source of the page that shows a row or a figure is not so marked
      const shows = new Set(elementsOf(creditsIn(raw)).filter((x) => !/ data-(?:overview|made)/u.test(x)).map((x) => shortSource(lineOf(x)).replace(/-Mitwirkende$/u, "")));
      for (const x of elementsOf(creditsIn(raw)).filter((x) => (x.includes(" data-overview") || (x.includes(" data-made") && !mustStandInMade(inViewOf(null, lineOf(x)))))).map((x) => shortSource(lineOf(x)).replace(/-Mitwirkende$/u, ""))) if (x !== "" && !shows.has(x) && !x.includes("BKG")) expect(parts.map((p) => p.replace(/^Quelle: | \([^)]*\)$/gu, "")), `${at}: only asked`).not.toContain(x);
      // the BKG's notice: once on a page that shows its data
      const notices = all(html, ".sources__notice").map((x) => words(x).replace(/^· /u, ""));
      expect(new Set(notices).size, `${at}: ${notices.join(" | ")}`).toBe(notices.length);
      expect(notices.some((x) => x.startsWith("© BKG (")), at).toBe(held.includes("© BKG ("));
      for (const card of all(html, CARD)) {
        const own = all(card, ".sources__line");
        const name = card.attrs["id"] ?? card.attrs["class"] ?? "";
        expect(own.length, `${at} ${name}`).toBeLessThanOrEqual(1);
        if (own.length === 1) kinds.add(name.replace(/\d+/gu, "").split(" ")[0]!);
      }
      for (const [i, line] of lines.entries()) {
        const above = own.has(line) ? lines.slice(0, i).filter((l) => shown.has(l)).map((l) => words(first(l, ".sources__view"))) : [];
        if (own.has(line)) expect(namesOf(words(first(line, ".sources__view"))).filter((x) => above.flatMap(namesOf).includes(x)), `${at}: named above`).toEqual([]);
        const fold = first(line, "details")!;
        expect("open" in fold.attrs, at).toBe(false);
        // the control that opens it holds its label and at most a number, no link
        const label = words(first(line, "summary")!);
        expect(label, at).toMatch(new RegExp(`^${copy.creditsMore}(?: \\(\\d+\\))?$`, "u"));
        expect(all(first(line, "summary")!, "a"), at).toHaveLength(0);
        const sources = all(first(line, ".sources__list")!, "p.credit").map((p) => words(p));
        expect(new Set(sources).size, `${at}: ${sources.join(" | ")}`).toBe(sources.length);
        const view = words(first(line, ".sources__view"));
        const names = view.split(" · ").filter((x) => x !== "");
        // a line in view has words, and each of its names has: none is empty
        for (const v of all(line, ".sources__view")) expect(text(v).split("·").map((x) => x.trim()), `${at}: an empty name`).not.toContain("");
        expect(new Set(names).size, `${at}: ${view}`).toBe(names.length);
        expect(fits(label, view), `${at}: ${label} ${view}`).toBe(true);
        for (const k of AT_FIGURE) expect(view.split(copy.caution[k]).length, `${at}: ${view}`).toBeLessThanOrEqual(2);
        // what must be named is, unless the line gives a number in its place
        const counted = /\(\d+\)$/u.test(label);
        // the page's own line, too, where a line above has it inside and says so
        const heldAbove = own.has(line) ? lines.slice(0, i).filter((l) => shown.has(l) && /\(\d+\)$/u.test(words(first(l, "summary")!))).map((l) => words(first(l, ".sources__list"))) : [];
        const said = [view, ...above, ...heldAbove].join(" · ");
        for (const s of sources) {
          const view = inViewOf(null, s);
          if ((mustStand(view) || view.form === "holders") && !counted) expect(said, `${at}: ${s}`).toContain(shortestOf(view, shortSource(s).replace(/-Mitwirkende$/u, "")).split(" (")[0]);
        }
      }
    }
    expect(folded, "the home folds a tile").toBeGreaterThan(0);
  }, 60_000);
});

/**
 * The sources a card shows something of, or may, whose class asks for the name (`mustStand`), and which its line leaves
 * inside; of the sources of a figure made of many, those whose class asks for it there too (`mustStandInMade`). Each credit
 * that is not marked as only asked carries a sign of its own through the rewrite.
 */
function unnamed(raw: string): readonly string[] {
  const html = rewritten(raw.replace(/<(?:p|li)(?! data-overview)[^>]* class="credit"[^>]*>/gu, (tag) => (tag.includes(" data-overview") ? tag : tag.includes(" data-made") ? `${tag}<b data-shown></b>` : `${tag}<i data-shown></i>`)));
  const inView = new Set<string>();
  const { root } = parse(html);
  const lines = all(root, ".sources__line");
  // only the page's own line may leave a name to a line above it
  const own = new Set([...all(root, "#station-sources, #sources").flatMap((x) => all(x, ".sources__line")), ...(html.includes("</footer></main>") ? lines.slice(-1) : [])]);
  return lines.flatMap((line) => {
    const view = words(first(line, ".sources__view"));
    const left = all(line, ".sources__list p").filter((p) => all(p, "i").length + all(p, "b").length > 0).flatMap((p) => {
      const said = lineOf(`<p>${words(p)}</p>`);
      const form = inViewOf(null, said);
      if (!(all(p, "i").length > 0 ? mustStand(form) : mustStandInMade(form))) return [];
      const name = shortestOf(form, shortSource(said).replace(/-Mitwirkende$/u, "")).replace(/^© | \([^)]*\)$/gu, "");
      // a database made of OpenStreetMap's names it too
      return [name, ...(said.includes("© OpenStreetMap") ? ["OpenStreetMap"] : [])]
        .filter((n) => !view.includes(n) && !(own.has(line) && [...inView].some((x) => x.includes(n))))
        .map((n) => `${n} | ${words(first(line, "summary"))} ${view}`);
    });
    for (const n of view.split(" · ")) inView.add(n.replace(/^(?:© |Quelle: )/u, "").replace(/ \([^)]*\)$/u, ""));
    return left;
  });
}
/** What the cards of a page say of its sources in the open (the legal list of all sources is no card): the paragraphs beside their lines that begin with, or are, the name of a publisher it credits. */
function namedInTheOpen(html: string): readonly string[] {
  const inside = all(html, ".sources__list").flatMap((l) => all(l, "p")).map((p) => lineOf(`<p>${words(p)}</p>`));
  const names = new Set(inside.flatMap((x) => [shortSource(x), x.split(" · ")[0]!]).map((x) => x.replace(/^(?:© |Quelle: )/u, "").replace(/-Mitwirkende$/u, "").replace(/ 20\d\d$/u, "")).filter((x) => x.length > 3));
  const outside = html.replace(/<footer class="sources__line"[\s\S]*?<\/footer>/gu, "");
  return all(outside, CARD).flatMap((card) => all(card, "p, li")).map((x) => words(x)).filter((x) => [...names].some((n) => x.replace(/^(?:© |Quelle: )/u, "") === n || x.replace(/^(?:© |Quelle: )/u, "").startsWith(`${n} · `) || x.startsWith(`${n}, © `)));
}
describe("a page whose every source is old", () => {
  const OLD_AT = "2026-06-01T04:00:00.000Z";
  it.each(["de", "ru"] as const)("%s: each card says so in one line at most, without a name; no publisher stands in the open beside a card's line", async (lang) => {
    let said = 0;
    let named = 0;
    await site.changed({ old: OLD_AT }, async () => {
      for (const c of CASES) {
        if (c.legal === true) continue;
        const at = `/${lang}${c.path}`;
        const html = rewritten(await (await site.answer(c.file, at, { lang, ...c.params }, lang, { asRendered: true })).text());
        expect(namedInTheOpen(html), at).toEqual([]);
        for (const card of all(html, CARD)) {
          const notes = all(card, "p.fresh--stale");
          said += notes.length;
          named += all(card, ".sources__list .credit__old").length;
          expect(notes.length, `${at} ${card.attrs["id"] ?? ""}: ${notes.map((x) => words(x)).join(" | ")}`).toBeLessThanOrEqual(1);
        }
      }
    });
    expect(said).toBeGreaterThan(10);
    expect(named).toBeGreaterThan(said);
  }, 60_000);
});

/** The lines whose names count as shown: nobody has to open a fold for them, and no refresh of a card replaces them. */
function shownLines(root: El): ReadonlySet<El> {
  const hidden = new Set([...all(root, "details").filter((d) => !("open" in d.attrs)), ...all(root, "[data-card]"), ...all(root, "[hidden]"), ...all(root, "template")].flatMap((x) => all(x, ".sources__line")));
  return new Set(all(root, ".sources__line").filter((l) => !hidden.has(l)));
}
/** The names in view of a line, without the words after them. */
const namesOf = (view: string): readonly string[] => view.split(" · ").map((x) => x.split(", ")[0]!).filter((x) => x !== "" && !x.includes(":"));

describe("the kinds of card", () => {
  it("are all here: a new kind is held to the rule by standing on one of these pages", () => {
    expect(kinds.size).toBeGreaterThanOrEqual(60);
  });
});
