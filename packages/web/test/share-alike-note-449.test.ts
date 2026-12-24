/**
 * The share-alike note on a translated page (#449): the page's own words, but both licence names come from the
 * server's German note, never from the copy deck (legal-strings A7), and the adaptation's licence keeps its URI (C6).
 */
import { describe, expect, it } from "vitest";
import { all, text } from "@viafrei/design/testing";
import { answerCreditsHtml } from "../src/lib/answer-html.js";
import type { AskEntry } from "../src/lib/ask.js";

const NOTE =
  "Diese Angaben stehen unter CC BY-SA (Share-alike), so lizenziert sie die Quelle; unsere Bearbeitung geben wir unter CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/) weiter: wer sie weitergibt oder daraus etwas Neues ableitet, muss das Ergebnis unter derselben Lizenz und mit dieser Quellenangabe weitergeben.";

const entry = (notes: readonly string[]): AskEntry => ({
  key: "parking",
  tool: "find_parking",
  askedAt: "2026-12-11T06:00:00Z",
  projection: { variant: "v", values: {}, names: {}, asOf: "2026-12-11T06:00:00Z", attribution: "Quelle", sources: [], notes: notes.map((text) => ({ text, lang: "de" })) },
});

describe("the share-alike note (#449)", () => {
  it("says the note in English with the source's licence and the linked adaptation licence, both from the note", () => {
    const html = answerCreditsHtml("en", entry([NOTE]));
    expect(html).toContain('lang="en"');
    expect(html).toContain("These figures are under CC BY-SA (share-alike), as their source licenses them");
    expect(all(html, 'a[href="https://creativecommons.org/licenses/by-sa/4.0/"]').map((e) => [e.attrs["rel"], text(e)])).toEqual([["license noopener noreferrer", "CC BY-SA 4.0"]]);
    expect(html).not.toContain("{source}");
  });

  it("keeps the German note verbatim on the German page", () => {
    expect(all(answerCreditsHtml("de", entry([NOTE])), 'p.qa-answer__note[lang="de"]').map(text)).toContain(NOTE);
  });
});
