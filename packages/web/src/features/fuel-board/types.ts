/** The board as the page renders it: what `answer.ts` makes of the API's answer once its shape holds. */
import type { NowMeta } from "../../shared/answer-meta.js";
import type { Grade } from "./rules.js";

export type BoardTown = { readonly ags: string; readonly name: string; readonly slug: string | null };
export type BoardStation = {
  readonly brand: string | null;
  readonly name: string | null;
  readonly street: string | null;
  readonly houseNo: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  readonly town: BoardTown | null;
  readonly prices: Readonly<Record<Grade, string | null>>;
  readonly observedAt: string;
  readonly current: boolean;
};
export type BoardLand = { readonly ags: string; readonly name: string; readonly nameEn: string; readonly heldCount: number; readonly stations: readonly BoardStation[] };
export type SummaryCheapest = {
  readonly price: string;
  readonly stationName: string | null;
  readonly brand: string | null;
  readonly street: string | null;
  readonly houseNo: string | null;
  readonly postcode: string | null;
  readonly city: string | null;
  readonly town: BoardTown | null;
  readonly land: string | null;
  readonly observedAt: string;
};
/** One grade of the summary: its register label and unit, the cheapest price, the median, and the newest price of it held (null: none). */
export type SummaryGrade = { readonly grade: Grade; readonly label: string; readonly unit: string; readonly cheapest: SummaryCheapest | null; readonly median: string | null; readonly newestPriceAt: string | null };
/** The sample the medians are of: its station count and the instants it spans (both null: no observation in it). */
export type BoardSummary = { readonly grades: readonly SummaryGrade[]; readonly sampleStations: number; readonly sampleFrom: string | null; readonly sampleTo: string | null; readonly windowSeconds: number; readonly qualifier: string };
export type FuelBoard = {
  readonly lands: readonly BoardLand[];
  readonly unplacedCount: number;
  readonly windowSeconds: number;
  readonly heldSeconds: number;
  readonly summary: BoardSummary | null;
  readonly meta: NowMeta;
};
