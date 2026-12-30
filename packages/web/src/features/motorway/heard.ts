/**
 * What a motorway's page lists beside the reports it counts: the messages of the police and the Länder, and the weather
 * warnings. They come in answers of their own, and "nothing is reported" speaks for them too (`blocks/quiet.ts`).
 */
import { type BlockRead, contextOf } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { gapIn, type Reports, reportsOfKinds, reportsText } from "../../blocks/quiet.js";
import { creditLines } from "../../shared/credit-lines.js";
import { objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { isWarningsFamily } from "../../site/summary-credit.js";
import { rowNow } from "../situation/phase.js";
import { failed, familiesOf, partOf, type Row } from "./along-parts.js";
import { exitWaysOf } from "./exit-ways.js";
import type { PageParts } from "./page-parts.js";
import { warningsOf } from "./weather.js";

export type Heard = {
  /** The messages in force. */
  readonly messages: readonly Row[];
  /** How many of them each card's kind holds. */
  readonly reports: Reports;
  readonly warnings: number;
  /** An answer that lists reports did not come, is old, or lacks a source. */
  readonly gap: boolean;
  /** The weather warnings did not come, or are old. */
  readonly weatherGap: boolean;
  /** The credit lines of what it holds. */
  readonly credits: readonly string[];
};

/** The credit lines of an answer's sources that `keep` admits. */
const linesOf = (lang: Lang, r: BlockRead | null | undefined, keep: (family: string) => boolean): string => (r == null ? "" : creditLines(contextOf(lang, r), r.meta.attribution.filter((a) => keep(a.family))).join(""));

/** A message's times, as `rowNow` judges every other report's. */
const timed = (m: Row): Row => ({ ...m, validity: { from: m["since"], until: m["until"] } });

export function heardOf(p: Pick<PageParts, "reads" | "exit" | "cond" | "view" | "now" | "lang">): Heard {
  const { reads, exit, cond, view, now, lang } = p;
  // a page of chosen layers did not ask for the cards it leaves out
  const asked = view.layers === null;
  const part = partOf(reads.messages ?? null, "messages");
  const messages = objs(part?.["items"]).filter((m) => rowNow(timed(m), now) === "in_force");
  const warnings = warningsOf(reads.weather?.data)?.length ?? 0;
  const told = familiesOf(messages, ["sourceFamily", "creditedFamilies"]);
  return {
    messages,
    reports: reportsOfKinds(messages.map((m) => m["kind"])),
    warnings,
    gap: gapIn(cond, ...(exit === null ? [] : [reads.exitWays, reads.exitLamp]), ...(asked ? [reads.messages] : [])) || exitWaysOf(reads.exitWays?.data)?.current === false || (part !== null && failed(part)),
    weatherGap: asked && gapIn(reads.weather),
    credits: [linesOf(lang, reads.messages, (f) => told.has(f)), ...(warnings === 0 ? [] : [linesOf(lang, reads.weather, isWarningsFamily)])],
  };
}

/** What it lists beside the counted, in words; null for nothing. */
export const heardText = (lang: Lang, h: Heard): string | null => reportsText(lang, h.reports) ?? (h.warnings === 0 ? null : `${BLOCKS_COPY[lang].mw.cards.kind.weather}: ${String(h.warnings)}`);
