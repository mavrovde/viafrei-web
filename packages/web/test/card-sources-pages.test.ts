/**
 * The owner's rule on every card of every kind of page, in every language (2026-12-30): a card that shows sourced data ends
 * with exactly one closed line of sources, nothing of a credit stands outside it, nothing is said twice, no name a licence
 * wants seen is hidden, and nothing the blocks credited is lost on the way there.
 *
 * Each page is rendered as the site renders it, before its cards' credits are gathered, and then sent through the rewrite
 * every answer passes (`lib/html-stream.ts`), so that both sides can be held against each other.
 */
import { shortSource, textOf } from "@viafrei/design";
import { all, first, type Node, text } from "@viafrei/design/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { pageRewriter } from "../src/lib/html-stream.js";
import { creditsIn } from "../src/lib/sources-line.js";
import { inViewOf } from "../src/shared/licence-class.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { CASES, type SitePages, startSitePages } from "./site-pages.js";

const CARD = "article, .pcard, .tile, .pagefirst, .qa-answer";
/** A phone's column in the caption's size: characters a line holds (358 px at 6.4 px a character). */
const PHONE_CHARS = 56;
const words = (x: string | Node | null): string => (x === null ? "" : typeof x === "string" ? textOf(x) : text(x)).replace(/\s+/gu, " ").trim();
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

describe.each(LIVE_LANGS)("the cards of every page, %s", (lang) => {
  it("each end in one closed line that holds what the blocks credited", async () => {
    const label = BLOCKS_COPY[lang].sources.creditsMore;
    const long: string[] = [];
    for (const c of CASES) {
      if (c.legal === true) continue;
      const raw = await (await site.answer(c.file, `/${lang}${c.path}`, { lang, ...c.params }, lang, { asRendered: true })).text();
      const html = rewritten(raw);
      const at = `/${lang}${c.path}`;
      const lines = all(html, ".sources__line");
      // no credit outside a line
      const listed = lines.flatMap((l) => all(l, ".sources__list").flatMap((x) => all(x, "p")));
      const outside = html.replace(/<footer class="sources__line"[\s\S]*?<\/footer>/gu, "");
      expect(creditsIn(outside), at).toBe("");
      // nothing credited is lost, and no licence or offer sentence
      const held = listed.map((p) => words(p)).join("\n");
      for (const credit of elementsOf(creditsIn(raw))) {
        const line = lineOf(credit);
        if (line !== "" && !held.includes(line)) expect(held, at).toContain(line);
      }
      for (const card of all(html, CARD)) {
        const own = all(card, ".sources__line");
        const name = card.attrs["id"] ?? card.attrs["class"] ?? "";
        expect(own.length, `${at} ${name}`).toBeLessThanOrEqual(1);
        if (own.length === 1) kinds.add(name.replace(/\d+/gu, "").split(" ")[0]!);
      }
      for (const line of lines) {
        const fold = first(line, "details")!;
        expect("open" in fold.attrs, at).toBe(false);
        // the control that opens it holds its label and at most a number, no link
        expect(words(first(line, "summary")!), at).toMatch(new RegExp(`^${label}(?: \\(\\d+\\))?$`, "u"));
        expect(all(first(line, "summary")!, "a"), at).toHaveLength(0);
        const sources = all(first(line, ".sources__list")!, "p.credit").map((p) => words(p));
        expect(new Set(sources).size, `${at}: ${sources.join(" | ")}`).toBe(sources.length);
        const view = words(first(line, ".sources__view"));
        const names = view.split(" · ").filter((x) => x !== "");
        expect(new Set(names).size, `${at}: ${view}`).toBe(names.length);
        // what must be named is, unless the line gives a number in its place
        const counted = /\(\d+\)$/u.test(words(first(line, "summary")!));
        for (const s of sources) {
          const form = inViewOf(null, s).form;
          if (form === "labelled" || form === "holders" || form === "prescribed" || form === "notice") expect(view, `${at}: ${s}`).toContain(shortSource(s).replace(/-Mitwirkende$/u, "").split(" (")[0]);
          else if (form === "changed" && !counted) expect(view, `${at}: ${s}`).toContain(shortSource(s));
        }
        if (names.length <= 2 && label.length + 3 + view.length > 2 * PHONE_CHARS) long.push(`${at}: ${view}`);
      }
    }
    // two names stand in two rows on a phone, and a third is there because its licence asks for it. An example answer and a
    // news entry may name two offices whose official names alone fill more
    expect(long.filter((x) => !/^\/[a-z]{2}(?:\/(?:connect|business|examples|news))?:/u.test(x)), "higher than two rows on a phone").toEqual([]);
  }, 60_000);
});

describe("the kinds of card", () => {
  it("are all here: a new kind is held to the rule by standing on one of these pages", () => {
    expect(kinds.size).toBeGreaterThanOrEqual(60);
  });
});
