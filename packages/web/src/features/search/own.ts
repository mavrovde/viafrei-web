/** The site's own kinds: its pages (`site/pages.ts`) and its News entries, which always answer. */
import { entriesFor } from "../../news/entries.js";
import { pageMeta } from "../../site/meta.js";
import { type Lang, type PageId, PAGES, pathFor } from "../../site/pages.js";
import { type Group, type Hit, shownOf } from "./hit.js";
import { type SearchAsk, wants } from "./kinds.js";

/** The fold both sides of a comparison go through: case, umlauts both ways, ß/ss, accents, hyphens and spaces. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** 3 the name is what was typed, 2 it begins with it, 1 a word of it does (or, from four letters, it contains it), else 0. */
export function score(name: string, q: string): number {
  const n = fold(name);
  const f = fold(q);
  if (f === "" || n === "") return 0;
  if (n === f) return 3;
  if (n.startsWith(f)) return 2;
  return n.split(" ").some((w) => w.startsWith(f)) || (f.length >= 4 && n.includes(f)) ? 1 : 0;
}

/** A page's name: its title without the brand's tail. */
const pageName = (id: PageId, lang: Lang): string => pageMeta(id, lang).title.replace(/\s+[–—-]\s+ViaFrei$/u, "");

/**
 * The pages a query names: by the page's name in the visitor's language, in German and in English (a German
 * "Datenschutz" typed on the English site still finds the page), and by its address word ("connect").
 */
export function pageHits(lang: Lang, q: string): readonly Hit[] {
  return PAGES.filter((p) => p.id !== "404" && p.id !== "start")
    .map((p): Hit => {
      const name = pageName(p.id, lang);
      return { kind: "page", name, where: [], href: pathFor(p.id, lang), score: Math.max(...[name, pageName(p.id, "de"), pageName(p.id, "en"), p.slug.slice(1)].map((k) => score(k, q))) };
    })
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, lang));
}

/** The News entries a query names, by their title in the visitor's language (an entry has text in some languages only), the newest first. */
function newsHits(lang: Lang, q: string): readonly Hit[] {
  return entriesFor(lang)
    .map((e) => ({ date: e.date, hit: { kind: "news", name: e.t.title, where: [e.date], href: `${pathFor("news", lang)}#${e.id}`, score: score(e.t.title, q) } satisfies Hit }))
    .filter((x) => x.hit.score > 0)
    .sort((a, b) => b.hit.score - a.hit.score || b.date.localeCompare(a.date))
    .map((x) => x.hit);
}

/** The site's own groups an ask wants. */
export const ownGroups = (lang: Lang, q: string, ask: SearchAsk): readonly Group[] =>
  ([["page", pageHits], ["news", newsHits]] as const).flatMap(([kind, find]) => {
    const all = wants(ask, kind) ? find(lang, q) : [];
    const hits = shownOf(all, ask);
    return hits.length === 0 ? [] : [{ kind, best: Math.max(...all.map((h) => h.score)), total: all.length, hits }];
  });
