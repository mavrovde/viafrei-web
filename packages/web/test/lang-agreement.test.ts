/**
 * One language list, three copies (#753): the shell's `LIVE_LANGS` (it may not
 * import a database-holding workspace at run time, `check_web_boundary.sh`),
 * `@viafrei/ingest`'s `SITE_LANGS` (the words the ingest renders for the
 * cards) and the digest's tile languages. They must agree
 * in order and in their `Intl` tags, or a page would be listed whose fragments
 * answer 400, or formatted with another locale than its text.
 */
import { describe, expect, it } from "vitest";
import { LIVE_LANGS } from "../src/site/pages.js";
import { TAGS } from "../src/lib/dates.js";
import { LOCALES, reviewedLocales } from "../src/i18n/locales.js";
import { appReference } from "./app-reference.js";
const { SITE_INTL, SITE_LANGS } = await appReference(import.meta.url, "@viafrei/ingest");
const { CORE_SITE_LANGS: CORE_LANGS, EXTRA_LANGS } = await appReference(import.meta.url, "@viafrei/digest");

describe("the site's languages agree across the packages (#753)", () => {
  it("the shell and the digest list the same languages in the same order", () => {
    expect(["de", "en", ...EXTRA_LANGS]).toEqual([...LIVE_LANGS]);
  });
  it("every live language is a site language of the ingest, in the ingest's order", () => {
    expect(SITE_LANGS.filter((l) => (LIVE_LANGS as readonly string[]).includes(l))).toEqual([...LIVE_LANGS]);
  });
  it("the registry knows every site language, and a language is live exactly when it is reviewed", () => {
    expect(LOCALES.map((l) => l.code)).toEqual([...SITE_LANGS]);
    expect(reviewedLocales().map((l) => l.code)).toEqual([...LIVE_LANGS]);
  });
  it("#921 C7: the l10n core's SITE_LANGS is the shell's locale registry and the digest's tile languages", () => {
    expect([...CORE_LANGS]).toEqual(LOCALES.map((l) => l.code));
    expect([...CORE_LANGS]).toEqual(["de", "en", ...EXTRA_LANGS]);
    // one list, not a copy: the retired core re-exported the ingest's (one object, checked when the app was
    // recorded); its recorded answer is the same list, element for element
    expect([...CORE_LANGS]).toEqual([...SITE_LANGS]);
  });
  it("each live language formats with the ingest's Intl tag (pt-PT, sr-Cyrl-RS)", () => {
    for (const l of LIVE_LANGS) expect(TAGS[l], l).toBe(SITE_INTL[l]);
  });
});
