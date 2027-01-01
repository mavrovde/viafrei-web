/** What is in force: a row's own time against the clock. */

/** The own time of the phase whose words a row shows (viafrei-api#553); null where the answer states none, so the row reads as before. A start or an end the publisher leaves open is null. */
export function phaseOf(s: { readonly wordsPhase?: unknown }): { readonly from: Date | null; readonly until: Date | null } | null {
  const p = typeof s.wordsPhase === "object" && s.wordsPhase !== null ? (s.wordsPhase as Readonly<Record<string, unknown>>) : {};
  const at = (v: unknown): Date | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);
  const from = at(p["from"]);
  const until = at(p["until"]);
  return from === null && until === null ? null : { from, until };
}

/**
 * How the phase of a row's words stands at `now`; null for works told as a whole. The API's answer is kept for minutes and
 * its `state` with it, so the clock may put a phase in force that was read as still to come, but never takes one out that
 * was read as in force: at its end the next phase may start that minute, and only the next reading knows it (`reached`).
 * Such a phase stands until the whole works end or the API says it has ended.
 */
export function phaseNow(s: { readonly wordsPhase?: unknown; readonly validity?: unknown }, now: Date): "not_begun" | "in_force" | "reached" | "ended" | null {
  const phase = phaseOf(s);
  if (phase === null) return null;
  const t = now.getTime();
  const { state } = s.wordsPhase as { readonly state?: unknown };
  const works = Date.parse(String((s.validity as { readonly until?: unknown } | null | undefined)?.until));
  const over = phase.until !== null && phase.until.getTime() <= t;
  if (works <= t) return "ended";
  if (state === "in_force") return over ? "reached" : "in_force";
  if (over) return "ended";
  if (phase.from !== null && phase.from.getTime() > t) return "not_begun";
  return state === "ended" && phase.until === null ? "ended" : "in_force";
}

/** A closure (or any other row) as far as its time goes. */
export type RowNow = "to_come" | "in_force" | "over";
export type Timed = { readonly wordsPhase?: unknown; readonly validity?: unknown };

/**
 * THE one rule of what is in force at `now`, for a row with a phase and for one told as a whole: every list, lamp, count,
 * heading and map mark asks it. A phase by `phaseNow` (one whose end is reached with the next not read still stands); a
 * row without one by its own start and end, an instant it does not state deciding nothing.
 */
export function rowNow(s: Timed, now: Date): RowNow {
  const phase = phaseNow(s, now);
  if (phase !== null) return phase === "not_begun" ? "to_come" : phase === "ended" ? "over" : "in_force";
  const v = (s.validity ?? {}) as { readonly from?: unknown; readonly until?: unknown };
  if (Date.parse(String(v.from)) > now.getTime()) return "to_come";
  return Date.parse(String(v.until)) <= now.getTime() ? "over" : "in_force";
}

/** Whether the row counts among what holds at `now`: a closure while it is in force, any other from its start on. */
export const holdsNow = (s: Timed & { readonly kind?: unknown }, now: Date): boolean => (s.kind === "closure" ? rowNow(s, now) === "in_force" : rowNow(s, now) !== "to_come");
/** The rows of an answer over the days ahead: those whose time has come, then those still to come, each part in its own order. */
export function byTime<T>(rows: readonly T[], of: (x: T) => Timed, now: Date): readonly [come: readonly T[], ahead: readonly T[]] {
  const isAhead = (x: T): boolean => rowNow(of(x), now) === "to_come";
  return [rows.filter((x) => !isAhead(x)), rows.filter(isAhead)];
}
