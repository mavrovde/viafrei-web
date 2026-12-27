/** Small inputs for the tests of the motorway cards' decisions: an answer, a report and its place, and what a visitor reads of a card. */
import { decode } from "@viafrei/design/testing";
import type { BlockRead } from "../../src/blocks/common.js";
import type { PlacedReport } from "../../src/features/motorway/junctions.js";

/** The minute every card is written at: 12:00 in Berlin. */
export const NOON = new Date("2026-12-27T11:00:00Z");
/** An instant so many hours from it, as an answer states one. */
export const hours = (h: number): string => new Date(NOON.getTime() + h * 3_600_000).toISOString();

export const credit = (family: string, text = `Amt ${family}, CC BY 4.0`) => ({ family, domain: "mobility", publisher: family, text, licence: "CC BY 4.0", licenceUrl: "", shareAlike: false, shareAlikeOffer: null, termsUrl: null, sourceUrl: null });
type Credit = BlockRead["meta"]["attribution"][number];

/** An answer written at noon, crediting `families` (a family by its name, or a whole line). */
export const answer = (data: unknown, families: readonly (string | Credit)[] = [], o: { readonly stale?: boolean; readonly meta?: Readonly<Record<string, unknown>> } = {}): BlockRead => ({
  data,
  meta: { requestId: "", generatedAt: NOON.toISOString(), language: "de", asOf: null, attribution: families.map((f) => (typeof f === "string" ? credit(f) : f)), notes: { condition: [], purpose: [] }, warnings: [], notesByFamily: {}, ...o.meta },
  heldMs: 0,
  stale: o.stale ?? false,
});

/** A report in the card `card`, with what a case says of it; by itself it has begun, has no end and names no junction. */
export const report = (card: PlacedReport["card"], s: Readonly<Record<string, unknown>> = {}): PlacedReport =>
  ({ card, anchor: "", s: { id: "r", kind: "other", direction: "unknown", directionText: null, location: null, validity: { from: hours(-2), until: null }, lanes: null, delayMin: null, headline: "", description: null, textLanguage: "de", blocked: false, closureScope: null, position: null, sourceFamily: "autobahn", ...s } }) as PlacedReport;

/** What a visitor reads of a card: its words, one blank between them; of a picture its label. */
export const words = (html: string): string =>
  decode(html.replace(/<[^>]*role="img" aria-label="([^"]*)"[^>]*>/gu, " $1 ").replace(/<[^>]*>/gu, " "))
    .replace(/\s+/gu, " ")
    .replace(/ ([,.;:)])/gu, "$1")
    .replaceAll("( ", "(")
    .trim();
/** The words of every element of `tag`, with `mark` in its opening tag, in the order they stand. */
export const each = (html: string, tag: string, mark = ""): string[] => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*${mark}[^>]*>([\\s\\S]*?)</${tag}>`, "gu"))].map((m) => words(m[1]!));
/** Where the links of a card lead, and with what words. */
export const links = (html: string): string[] => [...html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gu)].map((m) => `${words(m[2]!)} -> ${decode(m[1]!)}`);
