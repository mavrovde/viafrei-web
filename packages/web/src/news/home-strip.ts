/** The home's News strip: which entries it shows, and in what order. */

/** How many entries the home's News strip shows (owner 2026-10-15: "there must be usually 7 news items"). */
export const HOME_NEWS_COUNT = 7;

/**
 * The home strip's entries, most valuable first (owner 2026-10-15: "choose the most valuable integrations and
 * features"): chosen by what a driver gains, not by date. A newer entry is not shown on the home until it is ranked
 * here, but it is on the News page at once.
 */
export const HOME_NEWS: readonly string[] = [
  // #1020: the 2.3 summary leads the home strip; it took the place of "wasserstoff-bruecken-bahnhoefe" (still on the News page)
  "viafrei-2-3",
  "live-antworten-auf-der-seite",
  "autobahn-seiten",
  "autobahn-verkehrsmeldungen",
  "ladepunkte-23-betreiber",
  "parkapi-baden-wuerttemberg",
  "dwd-strassenzustand",
];
