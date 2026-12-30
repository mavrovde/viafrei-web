/** #1044: StaDa's facts of a station: what its page's title and structured data say beyond the name (`stationFactsOf`, `sections.ts`). */
export type StationFacts = {
  readonly street: string | null;
  readonly zip: string | null;
  readonly city: string | null;
  readonly lat: number | null;
  readonly lon: number | null;
  readonly stepless: "yes" | "partial" | "no" | null;
  /** The facilities the register states it has, in the page's words. */
  readonly amenities: readonly string[];
  /** Its service telephone, as the register states it. */
  readonly phone?: string | null;
  /** #1087: whose record the facts are — DB StaDa's, or the zHV's for a railway station StaDa does not list. */
  readonly source: "db_stada" | "delfi_zhv";
  /** #1095: the Land in the page's language and its two-digit key (the breadcrumb's middle and the lead), or null. */
  readonly land?: string | null;
  readonly landKey?: string | null;
  /** #1095: the town page the station belongs to (its Gemeinde's place page), or null. */
  readonly place?: { readonly slug: string; readonly name: string } | null;
  /** #1095: the record's own Stand (the graph's dateModified), or null. */
  readonly stand?: Date | null;
};
