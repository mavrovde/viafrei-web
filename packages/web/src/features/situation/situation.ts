/** A situation of the road as viafrei-api states it. */
import type { MessageTranslation } from "../../shared/translation.js";

/** The released RoadSituation's fields the entry reads, `state` and `town` among them. */
export type Situation = {
  readonly id: string;
  readonly kind: "closure" | "roadworks" | "jam" | "accident" | "hazard" | "restriction" | "weather" | "other";
  readonly direction: "north" | "east" | "south" | "west" | "both" | "unknown";
  readonly directionText: string | null;
  readonly location: { readonly lat: number; readonly lon: number } | null;
  /** Set by the page on an item the API calls planned: its time is said, never that it is in force. */
  readonly planOnly?: boolean;
  /** The whole work's start and end. */
  readonly validity: { readonly from: string; readonly until: string | null };
  /** API 2.26.0: the phase whose words the row shows, of works told in phases (viafrei-api#553); absent for works told as a whole: read by `phaseOf` alone. */
  readonly wordsPhase?: { readonly from: string | null; readonly until: string | null; readonly state: string } | null;
  readonly lanes: { readonly closed: number | null; readonly total: number | null } | null;
  readonly delayMin: number | null;
  /** The publisher's title, or ViaFrei's own word for the kind (`headlineBy`); empty when the licence allows neither. */
  readonly headline: string;
  /** Who worded the headline: `publisher`, `viafrei` (one fixed table of the API's) or null for an empty one. Absent: the publisher. */
  readonly headlineBy?: string | null;
  /** ViaFrei's own headline in the page's language, where the API's table holds it. */
  readonly headlineTranslation?: { readonly language: string; readonly text: string } | null;
  readonly description: string | null;
  readonly textLanguage: string;
  /**
   * Release A: on a page asked in another language than German, whether headline and description are in it (`done`),
   * still German while the API's translation is being made (`pending`), or German for good (`none`). Absent: as `done`.
   */
  readonly translation?: "done" | "pending" | "none";
  /**
   * The API's translation of `description` into the page's language (`MessageTranslation`): present only on a page in
   * another language than German when the licence permits; `pending` while it is made, `none` when it never will be.
   */
  readonly descriptionTranslation?: MessageTranslation | null;
  /** The road the situation is on ("A3", "B9"); null or absent off a numbered road. */
  readonly road?: string | null;
  /** The platform's stable key of the event (`source:sourceId#sourceKey`); null for a situation of no such record. */
  readonly eventKey?: string | null;
  readonly blocked: boolean;
  readonly closureScope: "ramp" | "carriageway" | null;
  readonly position: {
    readonly junctionFrom: string | null;
    readonly junctionTo: string | null;
    /** The junctions' numbers in the BASt register. */
    readonly junctionFromNumber?: string | null;
    readonly junctionToNumber?: string | null;
    /** What each junction is (interchange, triangle, junction): the API names it bare, its type word comes from here. */
    readonly junctionFromKind?: string | null;
    readonly junctionToKind?: string | null;
  } | null;
  readonly sourceFamily: string;
  /**
   * Release B: the Autobahn GmbH list a situation comes from — `warning`, `roadworks`, `closure`, `closure_entry_exit`
   * (an open enumeration); null for another publisher, absent while the API does not state it.
   */
  readonly autobahnList?: string | null;
  /** The Land's two-digit code. */
  readonly state?: string | null;
  /** The town of the stretch, with its slug for the place page; null for a situation placed on no junction. */
  readonly town?: { readonly name: string; readonly slug: string | null } | null;
  /** API 2.42: of a situation placed on no junction, the municipality its point lies in (`inside`), or the nearest one. */
  readonly nearMunicipality?: { readonly name: string; readonly slug: string | null; readonly inside: boolean } | null;
  /** API 2.22: the other families that state this same situation, listed once; the row names each beside `sourceFamily`. */
  readonly alsoFrom?: readonly string[];
  /** API 2.22: a city roadwork's place in its publisher's own words (German, the house number as published). */
  readonly place?: string;
  /** API 2.22: whom a city roadwork is done for or by; public bodies and companies alone (the API's reviewed list). Both enumerations are open. */
  readonly works?: readonly { readonly role: string; readonly name: string; readonly kind: string }[];
  /** API 2.28: what a city or Land states of its roadworks (width, limits, hours, reason, page), read by `work-facts.ts`; absent when it states none. */
  readonly workFacts?: unknown;
  /** The length of the stretch in metres. */
  readonly lengthM?: number | null;
};
