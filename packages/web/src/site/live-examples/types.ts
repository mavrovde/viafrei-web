/** What a card of the connect page's real answers is (`../live-examples.ts`), and the order the cards stand in. */
import type { MessageKey } from "../../i18n/index.js";
import type { SignKind } from "../signs.js";

/** Every card, in the order the pages show them. */
export const CARD_ORDER = [
  "stadtbahn", "bikes", "lift", "alert", "enbw", "ecomove", "ocpdb", "lsr", "charger", "hamburg",
  "hhworks", "muenster", "carpark", "motorway", "citywork", "landroad", "saxony", "bwroad", "roadworks", "kiel",
  "truckstop", "lorry", "parkride", "platform", "train", "region", "tomorrow", "closure", "weather", "fuelcity",
  "fuelroad", "fuelland",
] as const;
type LiveKey = (typeof CARD_ORDER)[number];
/** The fuel cards: answered live (owner decision 2026-12-02), so the deck holds their question and title only. */
export type LiveFuelKey = "fuelcity" | "fuelroad" | "fuelland";
/** A card whose answer is recorded: the deck holds its title, question, answer and note. */
export type RecordedKey = Exclude<LiveKey, LiveFuelKey>;
export type RecordedExample = LiveExample & { readonly key: RecordedKey };

/**
 * The domain a card shows — the examples page (#747) groups by it: bus, train and station
 * (`transit`), a place to park (`parking`), a place to charge (`charging`), a fuel price (`fuel`), and the
 * road itself — closures, roadworks, weather (`roads`).
 */
export const DOMAINS = ["transit", "parking", "charging", "fuel", "roads"] as const;
export type Domain = (typeof DOMAINS)[number];

export type LiveExample = {
  readonly key: LiveKey;
  /** What the card shows: the examples page's group (#747). */
  readonly domain: Domain;
  /** The release whose feed or answer the card was added for. */
  readonly added: `v${number}.${number}.${number}`;
  /** The tool that gave the answer — an identifier, not copy. */
  readonly tool: string;
  /** The German traffic sign the answer's card carries beside its title (owner 2026-10-05). */
  readonly sign: SignKind;
  /** The question, `{name}` standing for `name` (rendered untranslated). */
  readonly question: MessageKey;
  /** A proper name the question and the answer carry, never translated; it heads the answer. */
  readonly name?: string;
  /** Further proper names, by placeholder, wherever the question or the answer uses them — never translated. */
  readonly names?: Readonly<Record<string, string>>;
  /** The credit lines the answer carried: register ids, rendered verbatim and German from the catalogue. */
  readonly credits: readonly string[];
  /** The figures of ONE answer, by the deck's placeholder name. */
  readonly values: Readonly<Record<string, string>>;
  /**
   * The publisher's message text, unchanged, for a source whose terms bind the text itself (the RVWD condition of
   * `mobilithek_traffic_bw`, #454 C1): every language's answer must contain it verbatim, or the example may not exist.
   * `test/live-examples.test.ts` refuses such an example without it.
   */
  readonly verbatim?: string;
  /** Read off a recording, not production: to be re-checked against production after the deploy that enables the feed. */
  readonly recheck?: "v1.8.1" | "v1.8.2" | "v1.8.9" | "v1.8.10" | "v1.9.14";
};
