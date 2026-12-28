/** The head of a motorway or exit page: its evergreen title and description, its lead, its robots and its one address. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill, plural } from "../../blocks/copy.js";
import { exitHead, type HeadPair, motorwayHead } from "../../blocks/heads.js";
import type { BlockState } from "../../blocks/motorway-top.js";
import type { ExitVerdict } from "../../lib/exit-list.js";
import { arr, isObj } from "../../shared/json.js";
import { motorwayExitPath } from "../../site/motorways.js";
import type { Lang } from "../../site/pages.js";
import { type Conditions, countsOf } from "./conditions.js";
import type { ExitAddress } from "./exit-register.js";
import type { PageParts } from "./page-parts.js";
import { type Junction, junctionSlug } from "./route.js";

/** The API's answer for a motorway or exit page: the fragment, or why there is none. */
export type MotorwayApiAnswer =
  /** `exit`: an exit page's junction, its name and point (the place cards around it are read there). */
  | {
      readonly kind: "page";
      readonly road: string;
      readonly html: string;
      readonly state: BlockState;
      readonly exit?: { readonly name: string; readonly lat: number; readonly lon: number };
      /** #15: a stretch or direction page's own path tail below the road (`/a-to-b/towards-c`), "" for the whole road. */
      readonly choicePath?: string;
    }
  | { readonly kind: "unavailable" }
  /** The register holds no such road; `part`: it holds the road, but no such exit or stretch of it. */
  | { readonly kind: "not-found"; readonly part?: true };

/** The road-wide counts, the zero ones left out ("6 Sperrungen, 6 Staus"), or null when all are zero. */
export function countsText(lang: Lang, d: Conditions, now: Date): string | null {
  const n = BLOCKS_COPY[lang].mw.page.n;
  const w = countsOf(d, now);
  const parts = ([["closures", w.closures], ["jams", w.jams], ["warnings", w.warnings], ["roadworks", w.roadworks]] as const).filter(([, v]) => v > 0).map(([k, v]) => plural(lang, n[k], v));
  return parts.length === 0 ? null : parts.join(", ");
}

type MotorwayWords = (typeof BLOCKS_COPY)[Lang]["mw"];

/** The exit an exit page's segment names (null on the road's page), or the answer when the register has none of that name. No junction at all says nothing of an exit: the register may be half loaded (a road that truly has none is told before, `noExits`). */
export function exitOfSegment(junctions: readonly Junction[] | null, segment: string | undefined): { readonly exit: Junction | null } | { readonly answer: MotorwayApiAnswer } {
  if (segment === undefined) return { exit: null };
  const exit = junctions?.find((j) => junctionSlug(j) === segment);
  if (exit !== undefined) return { exit };
  return { answer: junctions === null || junctions.length === 0 ? { kind: "unavailable" } : { kind: "not-found", part: true } };
}

/**
 * The page's search head (owner 2026-12-22: titles and descriptions stable; `heads.ts`): the motorway's or the exit's
 * evergreen title and description, from the register alone — never what is reported now, so a closure, a jam, a quiet
 * road and a failed live read give the same head. A road's head is its name alone (no ends from the junction list, no
 * map word from the map: reads that can fail while the page answers); an exit page exists only with the register read.
 */
export function motorwayPageHead(lang: Lang, road: string, exit: Junction | null, junctions: readonly Junction[] | null): HeadPair {
  if (exit !== null) {
    const land = exit.state === null ? null : ((BLOCKS_COPY[lang].entries.lands as Readonly<Record<string, string>>)[exit.state] ?? exit.state);
    return exitHead(lang, road, exit, junctions, land);
  }
  return motorwayHead(lang, road);
}

/** The page's lead: plain for an old answer, else what is on the road now or that it is quiet, with the stand. */
export function pageLead(words: MotorwayWords, road: string, exit: Junction | null, counts: string | null, stand: string, stale: boolean): string {
  if (stale) return exit === null ? fill(words.seo.plain, { road }) : fill(words.exitSeo.plain, { road, exit: exit.name });
  if (exit === null) return counts === null ? fill(words.seo.quiet, { road, stand }) : fill(words.seo.now, { road, counts, stand });
  return counts === null ? fill(words.exitSeo.introQuiet, { road, junction: exit.name, stand }) : fill(words.exitSeo.introNow, { road, junction: exit.name, counts, stand });
}

/** An interchange's one address (#1110 item 1): the point GET /v1/motorways/{road}/exits/{exitId} names first, and the interchange's name. */
type InterchangeHead = { readonly name: string; readonly road: string; readonly number: string | null; readonly pointName: string };

/** The exit answer's `interchange` block, when the junction is one: its points, the canonical one first. */
function interchangeOf(r: BlockRead | null): InterchangeHead | null {
  const ix = r !== null && isObj(r.data) ? r.data["interchange"] : null;
  if (!isObj(ix)) return null;
  const name = ix["name"];
  const first = arr(ix["roads"])[0];
  if (typeof name !== "string" || !isObj(first) || typeof first["road"] !== "string" || typeof first["name"] !== "string") return null;
  return { name, road: first["road"].toLowerCase(), number: typeof first["number"] === "string" ? first["number"] : null, pointName: first["name"] };
}

/** The one address of an exit page: the exit list's (`exitVerdict`), which the exit sitemap holds too; with no list read, the interchange's first point or its own. */
function exitAddressOf(road: string, exit: Junction, ix: InterchangeHead | null, verdict: ExitVerdict): ExitAddress {
  if (typeof verdict === "object") return verdict;
  return ix === null ? { road, slug: junctionSlug(exit) } : { road: ix.road, slug: junctionSlug({ number: ix.number, name: ix.pointName }) };
}

/** The exit page's head: its junction (an interchange under its own name) and its one address (`data-canonical`). */
function exitAttrsOf(p: PageParts, exit: Junction): string {
  const ix = interchangeOf(p.reads.exitWays ?? null);
  const at = exitAddressOf(p.road, exit, ix, p.view.verdict);
  return ` data-exit="${esc(ix?.name ?? exit.name)}" data-exit-lat="${exit.lat.toFixed(5)}" data-exit-lon="${exit.lon.toFixed(5)}" data-canonical="${esc(motorwayExitPath(p.lang, at.road, at.slug))}"`;
}

/**
 * An exit page's robots: `index, follow` when the exit list has an address for it, its own or, for the further points of
 * an interchange, another page's: that page is named by the canonical alone, for a `noindex` beside it would say two
 * things of one page (viafrei-web#358). `noindex, follow` when the list has none. `unknown` when no list was read (the
 * exit sitemap is a 503 then): no verdict, and the page writes no mark.
 */
function exitRobots(verdict: ExitVerdict): string {
  if (verdict === "unknown") return "unknown";
  return verdict === "unlisted" ? "noindex, follow" : "index, follow";
}

/** The page's root tag: its search head, its robots and, on an exit page, its exit. */
export function pageRootTag(p: PageParts): string {
  const { exit } = p;
  // the search head is evergreen (owner 2026-12-22 09:58): what is reported now stays on the page, never in the head
  const { title, description } = motorwayPageHead(p.lang, p.road, exit, p.junctions);
  const robots = exit === null ? "index, follow" : exitRobots(p.view.verdict);
  const exitAttrs = exit === null ? "" : exitAttrsOf(p, exit);
  return `<section class="motorway" id="motorway" data-title="${esc(title)}" data-description="${esc(description)}" data-robots="${robots}"${exitAttrs} aria-labelledby="motorway-now-t">`;
}
