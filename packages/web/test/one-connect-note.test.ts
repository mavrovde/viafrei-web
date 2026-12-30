/**
 * The hint that an assistant answers only with ViaFrei connected (#1001) stands once per page (owner 2026-12-30): at or
 * before the first example a reader meets, on every kind of page and in every language; a page without an example has none,
 * and a part loaded into a page brings none. It speaks of "this answer" only where the page shows a single one. The rule is the page's last step (`oneConnectNote`), never a page's own.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { classesOf, type El, elements, first, text } from "@viafrei/design/testing";
import { oneConnectNote } from "../src/lib/connect-note.js";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { CASES, type SitePages, startSitePages } from "./site-pages.js";

/** An example: a question of the cards for the assistant, or an answer of it (a motorway's question belongs to its answer). */
const EXAMPLES = ["pcard__q", "qa-answer", "answer__a", "motorway__answer", "sign__a"];
const inAnswer = (e: El | null): boolean => e !== null && (classesOf(e).includes("motorway__examples") || inAnswer(e.parent));
const NOTE = "connect-note";

let site: SitePages;
const asking = new Set<string>();
beforeAll(async () => {
  site = await startSitePages();
}, 60_000);
afterAll(async () => site.close());

/** What stands in the body in the page's order: its notes and its examples. */
function order(html: string): readonly string[] {
  const body = first(html.replace(/<template\b[\s\S]*?<\/template>/gu, ""), "body");
  if (body === null) throw new Error("no body");
  return elements(body).flatMap((e) => (classesOf(e).includes(NOTE) ? ["note"] : classesOf(e).some((c) => EXAMPLES.includes(c)) && !(classesOf(e).includes("pcard__q") && inAnswer(e)) ? ["example"] : []));
}

describe.each(CASES.filter((c) => c.legal !== true))("$path", (c) => {
  it("says it once, at or before its first example, and not at all without one", async () => {
    for (const lang of LIVE_LANGS) {
      const r = await site.answer(c.file, `/${lang}${c.path}`, { lang, ...c.params }, lang);
      expect(r.status, lang).toBe(200);
      const html = oneConnectNote(await r.text());
      const seen = order(html);
      const examples = seen.filter((x) => x === "example").length;
      if (examples > 0) asking.add(c.path);
      const at = seen.indexOf("note");
      expect(seen.filter((x) => x === "note"), `${lang}: ${String(examples)} examples`).toHaveLength(examples === 0 ? 0 : 1);
      // an answer's note stands right under its bubble
      if (examples > 0) expect(text(first(html, `.${NOTE}__text`)!), lang).toBe(t(lang, examples > 1 ? "connectNote.cards" : "connectNote.text"));
      if (examples > 0) expect(at, lang).toBeLessThanOrEqual(1);
    }
  }, 180_000);
});

it("is asked of the pages that show examples, not of none", () => {
  for (const path of ["", "/connect", "/examples", "/place/koeln", "/station/koeln-hbf", "/autobahn/a7"]) expect([...asking], path).toContain(path);
});
