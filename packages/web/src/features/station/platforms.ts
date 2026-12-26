/** The card of the platforms: DB's station inventory, a row each with its height and its access. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { freshHtml } from "../../blocks/motorway-card.js";
import { pagedBody } from "../../lib/card-rows.js";
import { arr, int, isObj, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { card, leadP, sectionFoot } from "./card-parts.js";
import { platformsOf, type StationSections } from "./sections.js";

const FACTS = ["stepFree", "wheelchair", "tactileGuidance", "levelBoarding"] as const;
const FACT_HEAD: Readonly<Record<(typeof FACTS)[number], "stepFree" | "wheelchair" | "tactile" | "level">> = { stepFree: "stepFree", wheelchair: "wheelchair", tactileGuidance: "tactile", levelBoarding: "level" };

type PlatformRow = { readonly name: string; readonly height: string; readonly facts: readonly string[] };
/** One platform of the inventory: its name (else its tracks), its height in cm (a range where it differs along the platform) and what is known of its access; one the inventory does not state is unknown throughout. */
function platformRowOf(lang: Lang, x: Readonly<Record<string, unknown>>): PlatformRow {
  const p = BLOCKS_COPY[lang].station.platforms;
  const tracks = arr(x["tracks"]).filter((t): t is string => typeof t === "string");
  const h = isObj(x["heightCm"]) ? { min: String(int(x["heightCm"]["min"])), max: String(int(x["heightCm"]["max"])) } : null;
  const facts = isObj(x["facts"]) && x["stated"] !== false ? x["facts"] : {};
  return {
    name: str(x["name"]) ?? (tracks.length === 0 ? "" : fill(p.track, { t: tracks.join("/") })),
    height: h === null ? "" : `${h.min === h.max ? h.min : `${h.min}–${h.max}`} cm`,
    facts: FACTS.map((f) => {
      const v = facts[f];
      return typeof v === "string" && v in p.word ? v : "unknown";
    }),
  };
}

/** The platforms (`platforms` of the page: DB's station inventory): the station's own row, then each platform's. */
export function platformsCard(lang: Lang, page: BlockRead, s: StationSections, now: Date): string {
  const p = BLOCKS_COPY[lang].station.platforms;
  const sec = s["platforms"];
  const list = platformsOf(s);
  if (list.length === 0) return card(lang, "platforms", p.title, leadP(p.none), "", false, freshHtml(lang, page, now));
  const words = p.word as Readonly<Record<string, string>>;
  const head = `<tr><th scope="col">${esc(p.title)}</th><th scope="col">${esc(p.heightHead)}</th>${FACTS.map((f) => `<th scope="col">${esc(p.facts[FACT_HEAD[f]])}</th>`).join("")}</tr>`;
  const fact = (k: string): string => `<td class="stpage__fact stpage__fact--${k}">${esc(words[k] ?? "")}</td>`;
  const rows = list.map((x) => platformRowOf(lang, x)).map((x) => `<tr><th scope="row">${esc(x.name)}</th><td>${esc(x.height)}</td>${x.facts.map(fact).join("")}</tr>`);
  const table = pagedBody(lang, rows, "pcard-station-platforms-rest");
  const body = leadP(fill(p.lead, { n: list.length })) + `<div class="stpage__scroll"><table class="stpage__table"><thead>${head}</thead>${table.body}</table></div>${table.fold}`;
  return card(lang, "platforms", p.title, body, sectionFoot(lang, page, sec), false, freshHtml(lang, page, now));
}
