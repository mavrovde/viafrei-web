/**
 * What the API states of a source beside its data since viafrei-api 2.24.0, put into the world's answers, whose recordings
 * predate it: a family's `role` in `meta.freshness`, how far a road situation's source reaches and whose it is, and the
 * family an occupancy was read from, the sources a road's status was read without (none here), whose a detour
 * recommendation is, the other sources a charging site credits, and that a station unit's description may be shown. Synthetic values by the contract's own rules: a family with no fixed interval is a
 * `reference`, a source without a rank of its own has the precedence 1000. A value an answer already states stays.
 */
type Obj = Record<string, unknown>;

/** The families whose role is stated, not derived from their interval. */
const ROLES: Readonly<Record<string, string>> = { autobahn: "sweep", dwd_warnings: "warnings" };
/** The threshold the API gives a family with no fixed interval (its largest whole number). */
const NO_INTERVAL_S = Number.MAX_SAFE_INTEGER;
/** The official charging register. */
const CHARGING_REGISTER = "bnetza_lsr";
/** The road situations' own sources: the motorways' operator, and any other. */
const OPERATOR = { scope: "national", precedence: 0, motorwayOperator: true, plannedOnly: false } as const;
const OTHER = { scope: "national", precedence: 1000, motorwayOperator: false, plannedOnly: false } as const;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** Every object of the list `v` holds with `facts` under its own values. */
const each = (v: unknown, facts: Obj): unknown => (Array.isArray(v) ? v.map((x: unknown) => (isObj(x) ? { ...facts, ...x } : x)) : v);
/** The energy families an answer credits: the sources of its sites and of their points' live state. */
function energyOf(meta: unknown): readonly string[] {
  const credits: readonly unknown[] = isObj(meta) && Array.isArray(meta["attribution"]) ? meta["attribution"] : [];
  return credits.flatMap((a) => (isObj(a) && a["domain"] === "energy" && typeof a["family"] === "string" ? [a["family"]] : []));
}
/** A charging site's facts: it credits the answer's other energy families where one of its points states its live state. */
function siteFacts(o: Obj, energy: readonly string[]): Obj {
  const live = isObj(o["bay"]) || (Array.isArray(o["chargePoints"]) && o["chargePoints"].some((p) => isObj(p) && isObj(p["availability"])));
  return { alsoFamilies: live ? energy.filter((f) => f !== o["sourceFamily"]) : [], fromRegister: o["sourceFamily"] === CHARGING_REGISTER };
}

/** `situation`: whether an object is a road situation, by the contract's own list of what one always holds. */
export function withSourceFacts<T>(body: T, situation: (o: Obj) => boolean): T {
  const walk = (v: unknown, energy: readonly string[]): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x, energy));
    if (!isObj(v)) return v;
    const credited = isObj(v["meta"]) ? energyOf(v["meta"]) : energy;
    const out: Obj = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, credited)]));
    const family = out["family"];
    if (typeof family === "string" && "staleAfterS" in out) return { role: ROLES[family] ?? (out["staleAfterS"] === NO_INTERVAL_S ? "reference" : "source"), ...out };
    const occupancy = out["occupancy"];
    if (typeof out["sourceFamily"] === "string" && isObj(occupancy)) out["occupancy"] = { sourceFamily: out["sourceFamily"], ...occupancy };
    const status = out["roadStatus"];
    if (isObj(status)) out["roadStatus"] = { missingSources: [], ...status, guidance: each(status["guidance"], { publisher: null, locatedBy: [] }) };
    if (Array.isArray(out["facilities"])) out["facilities"] = each(out["facilities"], { label: null, descriptionShown: true });
    if (isObj(out["punctuality"]) && "sourceFamily" in out["punctuality"]) out["punctuality"] = { modes: [], ...out["punctuality"] };
    if (Array.isArray(out["chargePoints"]) && typeof out["sourceFamily"] === "string") return { ...siteFacts(out, credited), ...out };
    return situation(out) ? { ...(out["sourceFamily"] === "autobahn" ? OPERATOR : OTHER), ...out } : out;
  };
  return walk(body, []) as T;
}
