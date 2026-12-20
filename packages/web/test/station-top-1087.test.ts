/**
 * #1087 parts 2 and 3, the shell's half: the home's station block, and with nothing to show its ERROR state in the
 * page's language — its heading, the error note, the station search (GET `q` to the catalogue) and the link to every
 * station, never a missing block and never a figure or a credit the shell did not read.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { stationTopError } from "../src/lib/station-top.js";
import { clearHomeKept } from "../src/lib/home-kept.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";
import { t } from "../src/i18n/index.js";
import { appReference } from "./app-reference.js";
const { STATION_COPY } = await appReference(import.meta.url, "digest:src/presentation/i18n-station.js");


afterEach(() => {
  clearHomeKept();
  vi.useRealTimers();
});

describe("#1087: the home's station block in the shell", () => {



  it("the error state, every live language: heading, note, the search to the catalogue, every station — no figure, no credit", () => {
    for (const lang of LIVE_LANGS) {
      const html = stationTopError(lang);
      const root = first(html, "section#station-top")!;
      expect(root.attrs.class, lang).toBe("station-top is-error");
      expect(text(first(html, "h2.station-top__h")!), lang).toBe(t(lang, "now.stationTop.head"));
      expect(text(first(html, "p.station-top__none")!), lang).toBe(t(lang, "tile.errorNote"));
      const form = first(html, "form.station-top__search")!;
      expect(form.attrs.action, lang).toBe(pathFor("stations", lang));
      expect(all(form, "input").map((i) => i.attrs.name), lang).toEqual(["q"]);
      expect(first(html, "p.station-top__cta a")!.attrs.href, lang).toBe(pathFor("stations", lang));
      expect(all(html, ".credit, .sttop, ol"), lang).toHaveLength(0);
    }
  });

  it("the shell says what the digest says: the same heading, search words and catalogue name in every live language", () => {
    for (const lang of LIVE_LANGS) {
      const c = STATION_COPY[lang];
      expect(t(lang, "now.stationTop.head"), lang).toBe(c.top.head);
      expect(t(lang, "now.stationTop.search"), lang).toBe(c.index.search);
      expect(t(lang, "now.stationTop.go"), lang).toBe(c.index.go);
      expect(t(lang, "now.stationTop.all"), lang).toBe(c.index.head);
    }
  });

});
