/**
 * A publisher's note on a translated page (`noteHtml`): the German it carries — the RVWD's bodies, KVB's company name,
 * a publisher's own words quoted — is marked untranslated (`translate="no"`), the way every publisher name on the site
 * is, so a translated page's copy holds no unmarked German (#449). The German page prints the note as given.
 * The texts are the API's English notes as the recorded answers carry them (fixtures/api-snapshots/listSources.json).
 */
import { describe, expect, it } from "vitest";
import { all, parse, text } from "@viafrei/design/testing";
import { noteHtml, noteLang } from "../src/shared/credit-notes.js";
import type { RenderContext } from "../src/shared/render-context.js";

const meta = (language: string): RenderContext["meta"] => ({ requestId: "", generatedAt: "2026-10-03T08:00:00.000Z", language, asOf: null, attribution: [], notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {} });
const RVWD_EN =
  "Official traffic-warning-service (Verkehrswarndienst) messages of the Landesmeldestelle Baden-Württemberg, published under the Rahmenrichtlinie für den Verkehrswarndienst (RVWD); the condition of use is the RVWD. The message text is shown unabridged and only while current.";
const KVB_EN = "Kölner Verkehrs-Betriebe AG provides the data without any warranty.";
const HAMBURG_EN = "Free spaces of the Hamburg car parks: the publisher states „Diese Echtzeitdaten sind ungeprüft.“ — these real-time figures are unverified.";

/** The note's text outside every `translate="no"` element. */
const outsideNames = (html: string): string => html.replace(/<span translate="no"[^>]*>[^<]*<\/span>/g, " ").replace(/<[^>]+>/g, "");

/** The note's untranslated names, as written. */
const namesOf = (html: string): readonly string[] => all(html, 'span[translate="no"]').map(text);

describe("a publisher's German inside a note on a translated page is marked untranslated", () => {
  it("the RVWD note on /en: each German body a name, no German letter or word left as copy", () => {
    const html = noteHtml({ lang: "en", meta: meta("en") }, RVWD_EN);
    expect(namesOf(html)).toEqual(expect.arrayContaining(["Landesmeldestelle Baden-Württemberg", "Rahmenrichtlinie für den Verkehrswarndienst"]));
    expect(html).toContain('(<span translate="no" lang="de">Verkehrswarndienst</span>)');
    expect(outsideNames(html)).not.toMatch(/[äöüß]|\bfür\b/u);
  });
  it("KVB's company name and the Hamburg publisher's quoted words", () => {
    const kvb = noteHtml({ lang: "en", meta: meta("en") }, KVB_EN);
    expect(namesOf(kvb)).toContain("Kölner Verkehrs-Betriebe AG");
    expect(text(parse(kvb).root)).toContain("Kölner Verkehrs-Betriebe AG provides");
    const hh = noteHtml({ lang: "en", meta: meta("en") }, HAMBURG_EN);
    expect(namesOf(hh)).toContain("„Diese Echtzeitdaten sind ungeprüft.“");
    expect(outsideNames(hh)).not.toMatch(/[äöüß„]/u);
  });
  it("a third language prints the RVWD condition in its own words, names marked, as before", () => {
    const html = noteHtml({ lang: "nl", meta: meta("en") }, RVWD_EN);
    expect(html).toMatch(/^<span class="credit__note" lang="nl" data-kinds="legal_frame">Officiële meldingen/u);
    expect(namesOf(html)).toContain("Landesmeldestelle Baden-Württemberg");
  });
  it("the German page prints the note as given, names unmarked", () => {
    expect(noteHtml({ lang: "de", meta: meta("de") }, KVB_EN)).toBe(`<span class="credit__note" lang="en">${KVB_EN}</span>`);
  });
});

/** The MTS-K's German note as production prints it on /en (read 2026-12-10). */
const MTSK_DE =
  "Hinweis zu den Kraftstoffpreisdaten (MTS-K): Diese Daten dürfen ausschließlich zum Zweck der Verbraucherinformation verwendet werden; daher ist insbesondere eine Verwendung der Daten zur Information der Mineralölwirtschaft und/oder ihrer IT-Dienstleister nicht erlaubt.";

describe("a note keeps the language it is in, never the answer's meta.language", () => {
  it("German by its own words: lang=de, whatever the answer's language", () => {
    expect(noteLang(MTSK_DE)).toBe("de");
    expect(noteHtml({ lang: "en", meta: meta("en") }, MTSK_DE)).toMatch(/^<span class="credit__note" lang="de">Hinweis/u);
  });
  it("English by its own words: lang=en, even in an answer whose meta.language is de (KVB's line was marked German)", () => {
    for (const n of [KVB_EN, HAMBURG_EN, RVWD_EN]) expect(noteLang(n)).toBe("en");
    expect(noteHtml({ lang: "uk", meta: meta("de") }, KVB_EN)).toMatch(/^<span class="credit__note" lang="en">/u);
  });
  it("a German name or quote inside an English note does not make it German", () => {
    expect(noteLang("„Diese Daten sind nicht geprüft und nur zur Information.“ says the publisher of the data")).toBe("en");
  });
  it("neither: no language of its own", () => {
    expect(noteLang("CC BY 4.0")).toBeNull();
    expect(noteHtml({ lang: "en", meta: meta("en") }, "CC BY 4.0")).toBe('<span class="credit__note">CC BY 4.0</span>');
  });
});
