/**
 * The owner's rule on every card of every kind of page, in every language (2026-12-30): a card that shows sourced data ends
 * with exactly one closed line of sources, nothing of a credit stands outside it, nothing is said twice, no name a licence
 * wants seen is hidden, and nothing the blocks credited is lost on the way there. What a reader sees of all this, the line
 * and every note beside it together, is two rows of a phone at most; more only where a licence asks for more (`TALLER`).
 *
 * Each page is rendered as the site renders it, before its cards' credits are gathered, and then sent through the rewrite
 * every answer passes (`lib/html-stream.ts`), so that both sides can be held against each other.
 */
import { shortSource, textOf } from "@viafrei/design";
import { all, type El, first, parse, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { creditsIn } from "../src/lib/sources-line.js";
import { inViewOf } from "../src/shared/licence-class.js";
import { CAUTIONS, cautionsOf } from "../src/shared/note-kinds.js";
import { LIVE_LANGS, type Lang } from "../src/site/pages.js";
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

/** Why a text stands in view: the rule that asks for it. "" for a text no rule asks for. */
function reasonOf(lang: Lang, part: string): string {
  const caution = CAUTIONS.find((k) => part === BLOCKS_COPY[lang].sources.caution[k]);
  if (caution !== undefined) return caution;
  if (part === "Daten verändert") return "GeoNutzV § 3";
  if (/ \((?:ODbL|MTS-K|SID)\)$/u.test(part)) return "ODbL 4.3, MTS-K, SID";
  if (/^(?:Quelle|Datenbasis): /u.test(part)) return "DWDG § 7";
  if (/^© .*\bdl-de\/by-2-0$|^© GeoBasis-DE \/ BKG/u.test(part)) return "BKG";
  return "a name";
}
/**
 * What may be higher than two rows, by what stands in it, with the most rows any language needs. A name is there for its
 * licence alone (the test below holds that), the words of a note's kind by the steward's ruling of 2026-12-30.
 */
const TALLER: Readonly<Record<string, number>> = {
  // the licences' names alone: each of them asks for its own
  "a name": 3,
  "GeoNutzV § 3 + a name": 3,
  "GeoNutzV § 3 + ODbL 4.3, MTS-K, SID + a name": 3,
  "DWDG § 7 + ODbL 4.3, MTS-K, SID": 3,
  "DWDG § 7 + GeoNutzV § 3 + a name": 4,
  "BKG + DWDG § 7 + GeoNutzV § 3 + a name": 4,
  // the ruling's words after them
  "ODbL 4.3, MTS-K, SID + uncertain": 3,
  // the words for changed data are longer than "Quelle: ..."
  "DWDG § 7 + unverified": 3,
  "BKG + ODbL 4.3, MTS-K, SID + consumer_only": 3,
  "a name + not_for_navigation + signs_decide": 3,
  "a name + not_for_navigation + uncertain": 3,
  "may_change + no_permit": 3,
  "a name + may_change + no_permit": 4,
  "DWDG § 7 + a name + may_change + no_permit": 4,
  "BKG + DWDG § 7 + may_change + no_permit": 4,
  "GeoNutzV § 3 + a name + may_change + no_permit": 5,
  "DWDG § 7 + GeoNutzV § 3 + a name + may_change + no_permit": 6,
};
/** What a reader sees of a card's sources without opening them, higher than its rule allows; "" where it is not. */
function tooHigh(lang: Lang, card: string | El): string {
  const notes = all(card, ".sources__note").map((x) => words(x));
  const line = first(card, ".sources__line");
  const view = line === null ? "" : words(first(line, ".sources__view"));
  // the words after a name: each separated from it, or from the word before
  const copy = BLOCKS_COPY[lang].sources.caution;
  const cut = [...CAUTIONS.map((k) => copy[k]), "Daten verändert"].reduce((v, w) => v.replaceAll(new RegExp(`(?:, |; |: |^)${w.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}`, "gu"), ` · ${w}`), view);
  const parts = cut.split(" · ").filter((x) => x !== "");
  const chars = [line === null ? "" : words(first(line, "summary")), view].join(" · ").length;
  const rows = Math.ceil(chars / PHONE_CHARS) + notes.reduce((n, x) => n + Math.ceil(x.length / PHONE_CHARS), 0);
  const why = [...new Set([...parts.map((x) => reasonOf(lang, x)), ...(notes.length > 0 ? ["a note of no known kind"] : [])])].sort().join(" + ");
  return rows <= (TALLER[why] ?? 2) ? "" : `${why}: ${String(rows)} rows (${String(chars)} characters): ${[...notes, view].join(" / ")}`;
}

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
  });
});

describe.each(LIVE_LANGS)("the cards of every page, %s", (lang) => {
  it("each end in one closed line that holds what the blocks credited, two rows high", async () => {
    const copy = BLOCKS_COPY[lang].sources;
    const high: string[] = [];
    let folded = 0;
    for (const c of CASES) {
      if (c.legal === true) continue;
      const raw = await (await site.answer(c.file, `/${lang}${c.path}`, { lang, ...c.params }, lang, { asRendered: true })).text();
      const html = rewritten(raw);
      const at = `/${lang}${c.path}`;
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
      for (const box of boxesOf(html)) {
        const x = tooHigh(lang, box);
        if (x !== "") high.push(`${at}: ${x}`);
      }
      for (const [i, line] of lines.entries()) {
        const above = own.has(line) ? lines.slice(0, i).filter((l) => shown.has(l)).map((l) => words(first(l, ".sources__view"))) : [];
        if (own.has(line)) expect(namesOf(words(first(line, ".sources__view"))).filter((x) => above.flatMap(namesOf).includes(x)), `${at}: named above`).toEqual([]);
        const fold = first(line, "details")!;
        expect("open" in fold.attrs, at).toBe(false);
        // the control that opens it holds its label, which says when notes stand in it, and at most a number, no link
        const label = all(line, ".credit__note").length > 0 ? copy.creditsNotes : copy.creditsMore;
        expect(words(first(line, "summary")!), at).toMatch(new RegExp(`^${label}(?: \\(\\d+\\))?$`, "u"));
        expect(all(first(line, "summary")!, "a"), at).toHaveLength(0);
        const sources = all(first(line, ".sources__list")!, "p.credit").map((p) => words(p));
        expect(new Set(sources).size, `${at}: ${sources.join(" | ")}`).toBe(sources.length);
        const view = words(first(line, ".sources__view"));
        const names = view.split(" · ").filter((x) => x !== "");
        expect(new Set(names).size, `${at}: ${view}`).toBe(names.length);
        for (const k of CAUTIONS) expect(view.split(copy.caution[k]).length, `${at}: ${view}`).toBeLessThanOrEqual(2);
        // what must be named is, unless the line gives a number in its place
        const counted = /\(\d+\)$/u.test(words(first(line, "summary")!));
        const said = [view, ...above].join(" · ");
        for (const s of sources) {
          const { form } = inViewOf(null, s);
          if (form === "labelled" || form === "holders" || form === "prescribed") expect(said, `${at}: ${s}`).toContain(shortSource(s).replace(/-Mitwirkende$/u, "").split(" (")[0]);
          else if (form === "changed" && !counted) expect(said, `${at}: ${s}`).toContain(shortSource(s));
        }
      }
    }
    expect(high).toEqual([]);
    expect(folded, "the home folds a tile").toBeGreaterThan(0);
  }, 60_000);
});

/** The lines whose names count as shown: nobody has to open a fold for them, and no refresh of a card replaces them. */
function shownLines(root: El): ReadonlySet<El> {
  const hidden = new Set([...all(root, "details").filter((d) => !("open" in d.attrs)), ...all(root, "[data-card]"), ...all(root, "[hidden]"), ...all(root, "template")].flatMap((x) => all(x, ".sources__line")));
  return new Set(all(root, ".sources__line").filter((l) => !hidden.has(l)));
}
/** The names in view of a line, without the words after them. */
const namesOf = (view: string): readonly string[] => view.split(" · ").map((x) => x.split(", ")[0]!).filter((x) => x !== "" && !x.includes(":"));

/** Each element that holds a line or a note beside one of its own: a card, a figure, the page. */
function boxesOf(html: string): readonly string[] {
  // a line and the notes written right before it
  return [...html.matchAll(/(?:<p class="sources__note">(?:(?!<\/p>)[\s\S])*<\/p>)*<footer class="sources__line"[\s\S]*?<\/footer>/gu)].map((m) => m[0]);
}

describe("the kinds of card", () => {
  it("are all here: a new kind is held to the rule by standing on one of these pages", () => {
    expect(kinds.size).toBeGreaterThanOrEqual(60);
  });
  it("a long note planted beside a line is told", () => {
    const line = (credit: string): string => rewritten(`<article class="pcard"><p>1</p>${credit}</article>`);
    const credit = (note: string): string => `<p class="credit" lang="de" data-lang="de" data-lic="CC BY 4.0">Daten: Stadt Muster, CC BY 4.0 <span class="credit__note" lang="de">${note}</span></p>`;
    const known = line(credit("Die Stadt Muster stellt die Daten ohne jede Gewähr bereit."));
    expect(boxesOf(known).map((x) => tooHigh("de", x))).toEqual([""]);
    const planted = line(credit("Die Werte dieser Karte stammen aus einem Versuch, der noch läuft, und werden am Ende des Jahres neu berechnet; bis dahin sind sie vorläufig zu lesen."));
    expect(boxesOf(planted)).toHaveLength(1);
    expect(tooHigh("de", boxesOf(planted)[0]!)).toMatch(/^a note of no known kind: \d rows/u);
  });
});
