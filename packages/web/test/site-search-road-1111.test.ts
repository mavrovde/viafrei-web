/**
 * #1111 (2.5.8): the `road` kind in the shell — the digest's kinds and the shell's are one list, the header's merged
 * suggestions list the road group, and its heading is said in every language. The digest's answer is the digest's own
 * renderer's over its own `roadHits`, so the shape the shell parses cannot drift from the one the digest writes.
 */
import { describe, expect, it } from "vitest";
import { headerHtml } from "../src/features/search/header.js";
import type { Group, Hit, Results } from "../src/features/search/hit.js";
import { type Kind, SEARCHED_KINDS } from "../src/features/search/kinds.js";
import { renderResults } from "../src/features/search/print.js";

import { t } from "../src/i18n/index.js";
import { LIVE_LANGS } from "../src/site/pages.js";
import { all, text } from "@viafrei/design/testing";
import { appReference } from "./app-reference.js";
const { roadHits, SEARCH_KINDS } = await appReference(import.meta.url, "digest:src/analysis/site-search.js");
const { landOf } = await appReference(import.meta.url, "digest:src/cards/shared/html.js");
const { renderSiteSearch } = await appReference(import.meta.url, "digest:src/presentation/site-search-html.js");

/** The main app's answer read back as the merge takes it: its groups, with their hits. */
function parseDigest(html: string): Results | null {
  if (!html.startsWith('<div class="place-suggest')) return null;
  const groups = [...html.matchAll(/<section class="ss-group ss-group--([a-z]+) ss-best-([0-3]) ss-total-(\d+)">([\s\S]*?)<\/section>/g)].map((m): Group => {
    const [kind, best] = [m[1] as Kind, Number(m[2])];
    const hits = all(m[4] ?? "", "li.place-sug").map((li): Hit => ({ kind, name: all(li, ".place-opt__name").map(text)[0] ?? "", where: all(li, ".place-opt__where [translate]").map(text), href: all(li, "a.place-opt")[0]?.attrs.href ?? "", score: best }));
    return { kind, best, total: Number(m[3]), hits };
  });
  return { groups, partial: [], credits: "" };
}

const IDS = ["b51", "b510", "nw/l249", "by/l249"];
const answer = (lang: "de" | "en", q: string): string => {
  const hits = roadHits(lang, IDS, q, (a) => landOf(lang, a));
  return renderSiteSearch(lang, { groups: new Map([["road", { hits, total: hits.length }]]), partial: [] });
};

describe("#1111 the road kind in the shell", () => {
  it("the shell's searched kinds ARE the main app's, in its order", () => {
    expect([...SEARCHED_KINDS]).toEqual([...SEARCH_KINDS]);
  });

  it("'B51' in the header: the road group first, its page linked, its heading in the page's language", () => {
    for (const lang of ["de", "en"] as const) {
      const site = parseDigest(answer(lang, "B51"));
      expect(site?.groups.map((g) => [g.kind, g.best, g.total])).toEqual([["road", 3, 2]]);
      const html = headerHtml(lang, "B51", site);
      expect(all(html, "a.place-opt").map((a) => a.attrs.href)[0]).toBe(`/${lang}/road/b51`);
      expect(html).toContain(t(lang, "search.kind.road"));
    }
    expect(t("de", "search.kind.road")).toBe("Bundes- und Landesstraßen");
  });

  it("'L 249' on a results page: each Land's road with its Land, the heading said in every live language", () => {
    const site = parseDigest(answer("de", "L 249"));
    for (const lang of LIVE_LANGS) {
      const html = renderResults(lang, "L 249", site!, { mode: "page", kind: null, page: 1 });
      const head = all(html, ".ss-group__head").map((h) => text(h));
      expect(head[0], lang).toContain(t(lang, "search.kind.road"));
      expect(t(lang, "search.kind.road"), lang).not.toBe("search.kind.road");
    }
    const de = renderResults("de", "L 249", site!, { mode: "page", kind: null, page: 1 });
    expect(all(de, "a.place-opt").map((a) => a.attrs.href)).toEqual(["/de/road/by/l249", "/de/road/nw/l249"]);
    expect(de).toContain("Nordrhein-Westfalen");
  });
});
