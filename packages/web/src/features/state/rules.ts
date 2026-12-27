/** How many and how far: what a Land page asks for and shows (the main app's figures). */
export const STATE_LIMITS = { long: 5, longAgeH: 24, situations: 100, jams: 5, alerts: 5, railCities: 5, railMinTrips: 20, topRoadworks: 5, topWarnings: 2, gemeindeKm: 20, week: 5, weekDays: 7, stations: 5, affected: 50 } as const;
/** The most dots one Land's map draws (the main app's bound: it keeps the page's bytes). */
export const STATE_MAP_DOTS_MAX = 300;
/** The most lines an alert's row names. */
export const ALERT_LINES = 6;
/** The warning level from which the page's first block names a weather warning. */
export const TOP_WARNING_LEVEL = 2;

/** The sources a Land's figures are read from: the motorways' sweep and the municipality register. */
export const SWEEP = "autobahn";
export const TOWN_REGISTER = "bkg_gvisys";
/** The registers a Land's facts have come from so far. */
export const FACT_REGISTERS = [TOWN_REGISTER, "destatis_gv"] as const;
/** The Autobahn GmbH's short-term plans (AkD): a plan, said "geplant", never "läuft". */
export const SHORT_TERM_PLANS = "roadworks_akd";
