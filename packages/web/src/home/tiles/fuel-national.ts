/** GET /v1/fuel/national as the site reads it, and what of it the home's fuel tile shows. */

/** The Gemeinde a station's town names (`FuelNationalCheapest.town`, the API's `FuelBoardTown`); its slug only when the site has its page. */
export type FuelNationalTown = { readonly ags: string; readonly name: string; readonly slug: string | null };
/**
 * One grade of GET /v1/fuel/national (Release A, owner 2026-12-10), as viafrei-api's `FuelNationalGrade` states it:
 * the median and the cheapest price with its station, how many stations the figures were taken over (`stations`), the
 * observation window. Read checked (`fuelNationalOf`): a grade off this shape is left out, never rendered.
 */
export type FuelNationalGrade = {
  readonly grade: string;
  readonly stations: number;
  readonly medianEur: string;
  readonly cheapestEur: string;
  readonly cheapest: {
    readonly brand: string | null;
    readonly name: string | null;
    readonly street: string | null;
    readonly houseNo: string | null;
    readonly postcode: string | null;
    readonly city: string | null;
    readonly town: FuelNationalTown | null;
    readonly observedAt: string;
  };
  readonly observedFrom: string;
  readonly observedTo: string;
};
/** GET /v1/fuel/national's answer, site key only: its grades, its credit lines and the MTS-K consumer note. */
export type FuelNational = {
  readonly grades: readonly FuelNationalGrade[];
  /** The window the prices are from, in seconds (`data.windowSeconds`); null: the first grade's observed span. */
  readonly windowSeconds: number | null;
  /** The credit lines in the answer's order (`meta.attribution`), each with its licence text and source from `meta.credits`. */
  readonly attribution: readonly { readonly text: string; readonly licenceUrl: string | null; readonly sourceUrl: string | null }[];
  /** Where the prices' line links (`meta.attributionUrl`). */
  readonly attributionUrl: string | null;
  readonly purpose: string | null;
  readonly generatedAt: string;
};

const FUEL_GRADES = ["e5", "e10", "diesel"] as const;

/** A string with something in it (an answer's field read unchecked may be anything). */
const isText = (x: unknown): x is string => typeof x === "string" && x.trim() !== "";

/** The grades shown, in the board's order; one the API leaves out (too few stations) is not. */
export const shownGrades = (n: FuelNational): readonly FuelNationalGrade[] => FUEL_GRADES.flatMap((g) => n.grades.filter((x) => x.grade === g));

/** The window the prices come from, in seconds: the answer's, else the span the grade was observed over. */
export const windowSecondsOf = (n: FuelNational, g: FuelNationalGrade): number => n.windowSeconds ?? Math.max(0, Math.round((Date.parse(g.observedTo) - Date.parse(g.observedFrom)) / 1000));

/**
 * The names of the cheapest station: its brand, else its name, and the Gemeinde its town names (`town`, the API's),
 * else its published city (web 0.12.13 prod: a non-string word trimmed, a 500 on the language home; `fuelNationalOf`
 * checks each word).
 */
export const cheapestNames = (x: FuelNationalGrade["cheapest"]): readonly string[] => [[x.brand, x.name].find(isText), [x.town?.name, x.city].find(isText)].filter(isText);
