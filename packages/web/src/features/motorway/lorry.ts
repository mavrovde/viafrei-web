/** The card of the lorry networks along the road (`mwk-lorry`). */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { footnoteHtml } from "../../blocks/entry.js";
import { lorryKindOf, lorryOfferHtml, lorryWhatHtml } from "../../blocks/lorry-words.js";
import { cardHtml, freshHtml } from "../../blocks/motorway-card.js";
import { listMore } from "./layer-rows.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { showsOriginal } from "../../i18n/original.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { type AlongJunction, failed, familiesOf, junctionOf, mapOf, numOr, partOf, placedWhere, strOr, withheld } from "./along-parts.js";

/** One lorry row as today's entry writes it: where (its junctions), what (and its street), when (as published), who. */
function lorryRowHtml(lang: Lang, where: string, what: string, hours: string, publisher: string, at: unknown): string {
  const line = (cls: string, html: string): string => (html === "" ? "" : `<span class="entry__l ${cls}">${html}</span>`);
  const src = esc(fill(BLOCKS_COPY[lang].entries.sources, { list: publisher }));
  return `<li><div class="entry">${line("entry__where", where)}${line("entry__when", esc(hours))}${line("entry__what", what)}${line("entry__src", `${src}${mapOf(lang, at)}`)}</div></li>`;
}

/**
 * The lorry networks' card: per publisher its restrictions by kind, its priority sections and what the list leaves
 * out; then the restrictions and priority stretches in the road's order (by their first junction's place in the route),
 * the unplaced ones counted; the note, the credits and the ODbL offer. No card when no network holds a row here.
 */
export function lorryCard(lang: Lang, r: BlockRead | null, order: ReadonlyMap<string, number>, now: Date): string {
  const p = partOf(r, "lorryNetwork");
  if (r === null || p === null || withheld(p)) return "";
  const c = BLOCKS_COPY[lang].mw;
  const l = c.lorry;
  if (failed(p)) return cardHtml(lang, "lorry", c.cards.kind.lorry, null, freshHtml(lang, r, now), `<p class="motorway__error">${esc(l.error)}</p>`);
  const blocks = objs(p["blocks"]);
  if (blocks.length === 0) return "";
  const n = (x: number): string => numberFormat(TAGS[lang]).format(x);
  const counts = blocks.map((b) => {
    const who = nameHtml(strOr(b["publisher"], ""));
    const out: string[] = [];
    const restrictions = numOr(b["restrictions"], 0);
    const kinds = objs(b["kinds"]).map((k) => `${esc(l.kind[lorryKindOf(strOr(k["kind"], "other"))])} ${esc(n(numOr(k["count"], 0)))}`).join(", ");
    if (restrictions > 0) out.push(`<li>${fillHtml(l.restrictions, { who, n: esc(n(restrictions)), kinds })}</li>`);
    const segments = numOr(b["prioritySegments"], 0);
    if (segments > 0) out.push(`<li>${fillHtml(l.priority, { who, n: esc(n(segments)), routes: esc(n(numOr(b["priorityRoutes"], 0))) })}</li>`);
    const items = numOr(b["itemsLeftOut"], 0);
    const sections = numOr(b["sectionsLeftOut"], 0);
    const rest = [...(items > 0 ? [fill(l.cutItems, { n: n(items) })] : []), ...(sections > 0 ? [fill(l.cutSections, { n: n(sections) })] : [])];
    if (rest.length > 0) out.push(`<li>${fillHtml(l.cut, { who, rest: esc(rest.join(", ")) })}</li>`);
    return out.join("");
  });
  const rows: { readonly html: string; readonly at: number }[] = [];
  let unplaced = 0;
  for (const b of blocks) {
    const publisher = strOr(b["publisher"], "");
    unplaced += numOr(b["unplaced"], 0);
    // a row's own start junction and its place in the route's order; null when the route does not hold it
    const placed = (v: unknown): { readonly a: AlongJunction; readonly at: number } | null => {
      const a = junctionOf(v);
      const at = a === null ? undefined : order.get(a.id);
      return a === null || at === undefined ? null : { a, at };
    };
    for (const x of objs(b["items"])) {
      const p = placed(x["junctionFrom"]);
      if (p === null) {
        unplaced += 1;
        continue;
      }
      const street = [nonBlank(x["street"]), nonBlank(x["municipality"])].filter((s): s is string => s !== null).join(", ");
      const what = street === "" ? lorryWhatHtml(lang, x) : `${lorryWhatHtml(lang, x)} — ${nameHtml(street)}`;
      const hours = [showsOriginal(lang) ? nonBlank(x["days"]) : null, nonBlank(x["times"])].filter((s): s is string => s !== null).join(" ");
      rows.push({ at: p.at, html: lorryRowHtml(lang, placedWhere(lang, p.a, junctionOf(x["junctionTo"])), what, hours, publisher, x["location"]) });
    }
    for (const x of objs(b["stretches"])) {
      const p = placed(x["junctionFrom"]);
      if (p === null) {
        unplaced += 1;
        continue;
      }
      rows.push({ at: p.at, html: lorryRowHtml(lang, placedWhere(lang, p.a, junctionOf(x["junctionTo"])), esc(l.priorityPlain), "", publisher, x["location"]) });
    }
  }
  const sorted = [...rows].sort((a, b) => a.at - b.at).map((x) => x.html);
  const dbs = [...new Set(blocks.flatMap((b) => (Array.isArray(b["odblDatabases"]) ? (b["odblDatabases"] as unknown[]) : [])).filter((s): s is string => typeof s === "string"))];
  const credits = creditsFor(lang, r, familiesOf(blocks, ["creditedFamilies"]));
  return cardHtml(
    lang,
    "lorry",
    c.cards.kind.lorry,
    null,
    freshHtml(lang, r, now),
    `<p>${esc(l.lead)}</p><ul class="motorway__list">${counts.join("")}</ul>` + (sorted.length === 0 ? "" : listMore(lang, sorted)),
    { foot: `${footnoteHtml(lang, unplaced)}<footer class="motorway__foot"><p class="motorway__note">${esc(l.note)}</p>${credits}${lorryOfferHtml(lang, dbs)}</footer>` },
  );
}
