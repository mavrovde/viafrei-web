/**
 * A publisher's note on a translated page (`noteHtml`): the German it carries — the RVWD's bodies, KVB's company name,
 * a publisher's own words quoted — is marked untranslated (`translate="no"`), the way every publisher name on the site
 * is, so a translated page's copy holds no unmarked German (#449). The German page prints the note as given.
 * The texts are the API's English notes as the recorded answers carry them (fixtures/api-snapshots/listSources.json).
 */
import { describe, expect, it } from "vitest";
import { noteHtml, type RenderContext } from "../src/home/tiles-render.js";

const meta = (language: string): RenderContext["meta"] => ({ requestId: "", generatedAt: "2026-10-03T08:00:00.000Z", language, asOf: null, attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} });
const RVWD_EN =
  "Official traffic-warning-service (Verkehrswarndienst) messages of the Landesmeldestelle Baden-Württemberg, published under the Rahmenrichtlinie für den Verkehrswarndienst (RVWD); the condition of use is the RVWD. The message text is shown unabridged and only while current.";
const KVB_EN = "Kölner Verkehrs-Betriebe AG provides the data without any warranty.";
const HAMBURG_EN = "Free spaces of the Hamburg car parks: the publisher states „Diese Echtzeitdaten sind ungeprüft.“ — these real-time figures are unverified.";

/** The note's text outside every `translate="no"` element. */
const outsideNames = (html: string): string => html.replace(/<span translate="no">[^<]*<\/span>/g, " ").replace(/<[^>]+>/g, "");

describe("a publisher's German inside a note on a translated page is marked untranslated", () => {
  it("the RVWD note on /en: each German body a name, no German letter or word left as copy", () => {
    const html = noteHtml({ lang: "en", meta: meta("en") }, RVWD_EN);
    expect(html).toContain('<span translate="no">Landesmeldestelle Baden-Württemberg</span>');
    expect(html).toContain('<span translate="no">Rahmenrichtlinie für den Verkehrswarndienst</span>');
    expect(html).toContain('(<span translate="no">Verkehrswarndienst</span>)');
    expect(outsideNames(html)).not.toMatch(/[äöüß]|\bfür\b/u);
  });
  it("KVB's company name and the Hamburg publisher's quoted words", () => {
    expect(noteHtml({ lang: "en", meta: meta("en") }, KVB_EN)).toContain('<span translate="no">Kölner Verkehrs-Betriebe AG</span> provides');
    const hh = noteHtml({ lang: "en", meta: meta("en") }, HAMBURG_EN);
    expect(hh).toContain('<span translate="no">„Diese Echtzeitdaten sind ungeprüft.“</span>');
    expect(outsideNames(hh)).not.toMatch(/[äöüß„]/u);
  });
  it("a third language prints the RVWD condition in its own words, names marked, as before", () => {
    const html = noteHtml({ lang: "nl", meta: meta("en") }, RVWD_EN);
    expect(html).toMatch(/^<span class="credit__note" lang="nl">Officiële meldingen/u);
    expect(html).toContain('<span translate="no">Landesmeldestelle Baden-Württemberg</span>');
  });
  it("the German page prints the note as given, unmarked", () => {
    expect(noteHtml({ lang: "de", meta: meta("de") }, KVB_EN)).toBe(`<span class="credit__note" lang="de">${KVB_EN}</span>`);
  });
});
