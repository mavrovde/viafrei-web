/** The card of the lorry networks along the road (`mwk-lorry`). */
import { esc } from "@viafrei/design";
import type { Asked } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { lorryKindOf, lorryOfferHtml, lorryWhatHtml } from "../../blocks/lorry-words.js";
import { cardHtml, freshHtml } from "../../blocks/motorway-card.js";
import { showsOriginal } from "../../i18n/original.js";
import { TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { ownNotesHtml } from "../../shared/credit-lines.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, num, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { footnoteHtml } from "../situation/entry.js";
import { type AlongJunction, familiesOf, junctionOf, mapOf, partCard, placedWhere, type Row } from "./along-parts.js";
import { listMore } from "./layer-rows.js";

/** What one network holds on the road. */
type Network = {
  readonly publisher: string;
  readonly restrictions: number;
  readonly kinds: readonly { readonly kind: ReturnType<typeof lorryKindOf>; readonly count: number }[];
  readonly prioritySegments: number;
  readonly priorityRoutes: number;
  readonly itemsLeftOut: number;
  readonly sectionsLeftOut: number;
};
/** A row placed on the road, between its junctions. */
type LorryRow = {
  readonly publisher: string;
  readonly from: AlongJunction;
  readonly to: AlongJunction | null;
  /** The restriction; null for a stretch of the priority network. */
  readonly restriction: Row | null;
  readonly location: unknown;
};
type LorryNetworks = {
  readonly networks: readonly Network[];
  /** In the road's order. */
  readonly rows: readonly LorryRow[];
  /** Counted, never listed as placed. */
  readonly unplaced: number;
  readonly databases: readonly string[];
  readonly families: ReadonlySet<string>;
};

/**
 * The networks with the figures of the rows they list, for a page that lists a part of them (an exit's, `near-exit.ts`):
 * their restrictions, by kind; a network without a row is left out, but for one whose list is not whole, which says so. How
 * many sections and routes a priority stretch joins its row does not say, so no figure of them stands.
 */
export const countedByRows = (blocks: unknown): readonly Row[] =>
  objs(blocks).flatMap((b) => {
    const items = objs(b["items"]);
    if (items.length + objs(b["stretches"]).length + (num(b["itemsLeftOut"]) ?? 0) + (num(b["sectionsLeftOut"]) ?? 0) === 0) return [];
    const kinds = new Map<string, number>();
    for (const x of items) kinds.set(nonBlank(x["kind"]) ?? "other", (kinds.get(nonBlank(x["kind"]) ?? "other") ?? 0) + 1);
    return [{ ...b, restrictions: items.length, kinds: [...kinds].map(([kind, count]) => ({ kind, count })).sort((x, y) => y.count - x.count) }];
  });

/** The networks' blocks; `order`: each junction's place in the route. A row whose start junction the route does not hold is unplaced. */
export function lorryNetworksOf(blocks: readonly Row[], order: ReadonlyMap<string, number>): LorryNetworks {
  const count = (b: Row, key: string): number => num(b[key]) ?? 0;
  const publisherOf = (b: Row): string => nonBlank(b["publisher"]) ?? "";
  const networks = blocks.map((b) => ({
    publisher: publisherOf(b),
    restrictions: count(b, "restrictions"),
    kinds: objs(b["kinds"]).map((k) => ({ kind: lorryKindOf(nonBlank(k["kind"]) ?? "other"), count: count(k, "count") })),
    prioritySegments: count(b, "prioritySegments"),
    priorityRoutes: count(b, "priorityRoutes"),
    itemsLeftOut: count(b, "itemsLeftOut"),
    sectionsLeftOut: count(b, "sectionsLeftOut"),
  }));
  const listed = blocks.flatMap((b) => [...objs(b["items"]).map((x) => ({ b, x, restriction: x })), ...objs(b["stretches"]).map((x) => ({ b, x, restriction: null }))]);
  const placed = listed.flatMap(({ b, x, restriction }) => {
    const from = junctionOf(x["junctionFrom"]);
    const at = from === null ? undefined : order.get(from.id);
    return from === null || at === undefined ? [] : [{ at, row: { publisher: publisherOf(b), from, to: junctionOf(x["junctionTo"]), restriction, location: x["location"] } }];
  });
  return {
    networks,
    rows: [...placed].sort((a, b) => a.at - b.at).map((x) => x.row),
    unplaced: blocks.reduce((n, b) => n + count(b, "unplaced"), 0) + listed.length - placed.length,
    databases: [...new Set(blocks.flatMap((b) => (Array.isArray(b["odblDatabases"]) ? b["odblDatabases"].filter((s): s is string => typeof s === "string") : [])))],
    families: familiesOf(blocks, ["creditedFamilies"]),
  };
}

/** What a network holds here: its restrictions by kind, its priority sections, and what the list leaves out. */
function networkHtml(lang: Lang, n: Network): string {
  const l = BLOCKS_COPY[lang].mw.lorry;
  const who = nameHtml(n.publisher);
  const count = (x: number): string => numberFormat(TAGS[lang]).format(x);
  const kinds = n.kinds.map((k) => `${esc(l.kind[k.kind])} ${esc(count(k.count))}`).join(", ");
  const rest = [...(n.itemsLeftOut > 0 ? [fill(l.cutItems, { n: count(n.itemsLeftOut) })] : []), ...(n.sectionsLeftOut > 0 ? [fill(l.cutSections, { n: count(n.sectionsLeftOut) })] : [])];
  return [
    n.restrictions > 0 ? `<li>${fillHtml(l.restrictions, { who, n: esc(count(n.restrictions)), kinds })}</li>` : "",
    n.prioritySegments > 0 ? `<li>${fillHtml(l.priority, { who, n: esc(count(n.prioritySegments)), routes: esc(count(n.priorityRoutes)) })}</li>` : "",
    rest.length > 0 ? `<li>${fillHtml(l.cut, { who, rest: esc(rest.join(", ")) })}</li>` : "",
  ].join("");
}

/** One row as today's entry writes it: where (its junctions), when (as published), what (and its street), who. */
function rowHtml(lang: Lang, r: LorryRow): string {
  const x = r.restriction;
  const street = x === null ? "" : [nonBlank(x["street"]), nonBlank(x["municipality"])].filter((s) => s !== null).join(", ");
  // the days are the publisher's German words, the times figures
  const hours = x === null ? "" : [showsOriginal(lang) ? nonBlank(x["days"]) : null, nonBlank(x["times"])].filter((s) => s !== null).join(" ");
  const what = x === null ? esc(BLOCKS_COPY[lang].mw.lorry.priorityPlain) : lorryWhatHtml(lang, x) + (street === "" ? "" : ` — ${nameHtml(street)}`);
  const line = (cls: string, html: string): string => (html === "" ? "" : `<span class="entry__l entry__${cls}">${html}</span>`);
  const src = esc(fill(BLOCKS_COPY[lang].entries.sources, { list: r.publisher }));
  return `<li><div class="entry">${line("where", placedWhere(lang, r.from, r.to))}${line("when", esc(hours))}${line("what", what)}${line("src", `${src}${mapOf(lang, r.location)}`)}</div></li>`;
}

function lorryHtml(lang: Lang, r: BlockRead, p: Row, order: ReadonlyMap<string, number>, now: Date): string {
  const c = BLOCKS_COPY[lang].mw;
  const l = c.lorry;
  const blocks = objs(p["blocks"]);
  if (blocks.length === 0) return "";
  const v = lorryNetworksOf(blocks, order);
  const body = `<p>${esc(l.lead)}</p><ul class="motorway__list">${v.networks.map((n) => networkHtml(lang, n)).join("")}</ul>` + (v.rows.length === 0 ? "" : listMore(lang, v.rows.map((x) => rowHtml(lang, x))));
  const foot = `${footnoteHtml(lang, v.unplaced)}<footer class="motorway__foot">${creditsFor(lang, r, v.families)}${ownNotesHtml(lang, [{ html: esc(l.note), german: BLOCKS_COPY.de.mw.lorry.note }])}${lorryOfferHtml(lang, v.databases)}</footer>`;
  return cardHtml(lang, "lorry", c.cards.kind.lorry, null, freshHtml(lang, r, now), body, { foot });
}

/**
 * The lorry networks' card: per publisher its restrictions by kind, its priority sections and what the list leaves
 * out; then the restrictions and priority stretches in the road's order, the unplaced ones counted; the note, the credits
 * and the ODbL offer. No card when no network holds a row here.
 */
export const lorryCard = (lang: Lang, r: Asked, order: ReadonlyMap<string, number>, now: Date): string => partCard(lang, "lorry", r, "lorryNetwork", (a, p) => lorryHtml(lang, a, p, order, now), `<p class="motorway__error">${esc(BLOCKS_COPY[lang].mw.lorry.error)}</p>`);
