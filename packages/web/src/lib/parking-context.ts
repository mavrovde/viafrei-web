/**
 * The facts of a city's coach place and of its on-street bays, read as today's site reads them from the publisher's
 * facts the API passes through (`meta.around.roadContext[].facts`): how many coaches fit, the bays' rules with their
 * times in the publisher's code, the maximum stay and the vehicles. A port of the main app's `coachParkingFactsOf`,
 * `parkingTimesOf`, `streetParkingFactsOf` and `parkingTimesText`, so the two sites cannot read one row two ways.
 */

/** How an on-street bay is managed (the bay's variant and its second and third rules). */
export const STREET_PARKING_RULES = ["ticket", "disc", "unmanaged", "disabled", "ev_charging", "loading", "sharing", "disabled_personal", "restricted_stopping", "no_stopping", "unresolved", "other"] as const;
export type StreetParkingRule = (typeof STREET_PARKING_RULES)[number];
/** The days a rule's window holds on, as the publisher codes them (1–7 one weekday, 15 Mon–Fri, 16 Mon–Sat, 17 every day). */
export type ParkingDays = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun" | "mon_fri" | "mon_sat" | "daily";
export type ParkingWindow = { readonly days: ParkingDays; readonly from: string; readonly to: string };
type Facts = Readonly<Record<string, unknown>>;

const DAY_CODES: Readonly<Record<string, ParkingDays>> = { "1": "mon", "2": "tue", "3": "wed", "4": "thu", "5": "fri", "6": "sat", "7": "sun", "15": "mon_fri", "16": "mon_sat", "17": "daily" };

/** A place for coaches: how many coaches fit (null where the city states none) and the city's remark. */
export function coachParkingFactsOf(detail: string | null, facts: Facts): { readonly coaches: number | null; readonly remark: string | null } {
  const n = facts["coaches"];
  return { coaches: typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null, remark: detail !== null && detail.trim() !== "" ? detail.trim() : null };
}

/** An hour in the code ("8", "12.30", "12:30") as "HH:MM"; null outside a day. */
function hm(s: string): string | null {
  const m = /^(\d{1,2})(?:[.:](\d{2}))?$/u.exec(s);
  if (m === null) return null;
  const h = Number(m[1]);
  const min = m[2] === undefined ? 0 : Number(m[2]);
  return h > 24 || min > 59 || (h === 24 && min > 0) ? null : `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/**
 * A rule's times in the publisher's code ("16:8_18" Monday to Saturday 8 to 18, "15:8_18;6:8_12" two windows) as
 * windows; null for no code; "unreadable" for a code outside the description, which the row says rather than dropping,
 * so a stated time never turns into "all day".
 */
export function parkingTimesOf(code: unknown): readonly ParkingWindow[] | "unreadable" | null {
  if (typeof code !== "string" || code.trim() === "") return null;
  const out: ParkingWindow[] = [];
  for (const part of code.split(";").map((x) => x.trim()).filter((x) => x !== "")) {
    const m = /^(\d{1,2}):([\d.:]+)[_-]([\d.:]+)$/u.exec(part);
    const days = m === null ? undefined : DAY_CODES[m[1] as string];
    const from = m === null ? null : hm(m[2] as string);
    const to = m === null ? null : hm(m[3] as string);
    if (days === undefined || from === null || to === null) return "unreadable";
    out.push({ days, from, to });
  }
  return out.length === 0 ? null : out;
}

/**
 * An on-street bay row: its rules with their times, the maximum stay in minutes, the vehicles (null = any), its bays inside
 * the radius. What it states and this site cannot read (a rule, times without a rule, a longest
 * stay, a vehicle), and a first rule it does not state, is said as unresolved, so that no bay looks freer than its source says.
 */
export function streetParkingFactsOf(variant: string | null, facts: Facts, partsInside: number | null): {
  readonly rules: readonly { readonly rule: StreetParkingRule; readonly times: readonly ParkingWindow[] | "unreadable" | null }[];
  readonly maxMinutes: number | null;
  readonly vehicles: readonly ("cars" | "motorcycles" | "buses")[] | null;
  readonly bays: number;
} {
  const rule = (v: unknown): StreetParkingRule | null => (typeof v !== "string" || v.trim() === "" ? null : (STREET_PARKING_RULES as readonly string[]).includes(v) ? (v as StreetParkingRule) : "unresolved");
  const rules: { rule: StreetParkingRule; times: readonly ParkingWindow[] | "unreadable" | null }[] = [];
  const states = (x: unknown): boolean => x !== undefined && x !== null && (typeof x !== "string" || x.trim() !== "");
  const timesOf = (code: unknown): readonly ParkingWindow[] | "unreadable" | null => (states(code) && typeof code !== "string" ? "unreadable" : parkingTimesOf(code));
  // a bay always has a first rule; a second or third one is stated by its word or by its times alone
  rules.push({ rule: rule(variant) ?? "unresolved", times: timesOf(facts["when_1"]) });
  for (const i of ["2", "3"] as const) {
    const word = facts[`rule_${i}`];
    if (states(word) || states(facts[`when_${i}`])) rules.push({ rule: rule(word) ?? "unresolved", times: timesOf(facts[`when_${i}`]) });
  }
  const m = facts["max_minutes"];
  const maxMinutes = typeof m === "number" && Number.isInteger(m) && m > 0 ? m : null;
  const v = facts["vehicles"];
  const stated = typeof v === "string" ? v.split(",").map((x) => x.trim()).filter((x) => x !== "") : [];
  const vehicles = stated.filter((x): x is "cars" | "motorcycles" | "buses" => x === "cars" || x === "motorcycles" || x === "buses");
  const unread = (states(m) && maxMinutes === null) || vehicles.length < stated.length || (states(v) && typeof v !== "string");
  if (unread && !rules.some((r) => r.rule === "unresolved" && r.times === null)) rules.push({ rule: "unresolved", times: null });
  return { rules, maxMinutes, vehicles: vehicles.length === 0 ? null : vehicles, bays: partsInside ?? 1 };
}

/** A rule's windows in a language's day words ("Mo–Fr 08:00–18:00, Sa 08:00–12:00"), the times as the publisher states them. */
export function parkingTimesText(windows: readonly ParkingWindow[], days: Readonly<Record<ParkingDays, string>>): string {
  return windows.map((w) => `${days[w.days]} ${w.from}–${w.to}`).join(", ");
}
