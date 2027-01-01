/**
 * The facts of a place by their kind, whatever the place is (a car park, a shop, a station, a filling station) and whoever
 * states them. A fact has three states: a value; null, its source does not state it ("not stated", which is no "no"); and
 * undefined, the answer does not have the field, and nothing is said of it.
 */
import { instant } from "../../blocks/common.js";
import { arr, count, isObj, num, objOf, objs, str, strs } from "../../shared/json.js";
import type { MoreFacts } from "./more.js";
import { type Called, calledOf, type OperatorMark, operatorMarkOf } from "./name.js";
import { type Rule, ruleOf } from "./rule.js";
import type { Group } from "./table.js";

type Row = Readonly<Record<string, unknown>>;
type Stated<T> = T | null | undefined;

/** The hours of some days, as the API writes them: "HH:MM" in Berlin time. */
type DayHours = { readonly days: readonly string[]; readonly holidays: boolean; readonly from: string; readonly to: string };
/** `text` null: there is one, and neither its times nor its words could be read. */
export type HoursException = { readonly from: Date; readonly to: Date; readonly open: boolean } | { readonly text: string | null };
type Hours = {
  /** Null: the published hours could not be read whole, only `text` says them. */
  readonly always: boolean | null;
  readonly times: readonly DayHours[];
  readonly holidays: "stated" | "closed" | "unknown";
  readonly exceptions: readonly HoursException[];
  readonly text: string | null;
};
type Fee = { readonly charged: boolean | null; readonly text: string | null; readonly hours: string | null; /** In OpenStreetMap's notation. */ readonly condition: string | null };
type Stay = { readonly unlimited: boolean; readonly minutes: number | null; readonly text: string | null };

/** The greatest height of a vehicle; null: it is stated that there is no limit. */
type Height = { readonly centimetres: number | null };
type Payment = { readonly accepted: readonly string[]; readonly refused: readonly string[] };
const WHEELCHAIR = ["yes", "limited", "no", "designated"] as const;

export type PlaceFacts = {
  /** Which facts matter for the place (`table.ts`). */
  readonly group: Group;
  /** What the place is called (`name.ts`); null where the answer states nothing of it. */
  readonly called: Called | null;
  readonly rule: Rule;
  /** Open or closed now; null where the hours do not say it. */
  readonly now: { readonly open: boolean; /** When that changes. */ readonly next: Date | null } | null;
  readonly hours: Stated<Hours>;
  readonly fee: Stated<Fee>;
  readonly maxStay: Stated<Stay>;
  readonly spaces: Stated<number>;
  /** Bays for disabled people; 0 is stated as none. */
  readonly bays: Stated<number>;
  readonly address: Stated<string>;
  readonly operator: Stated<string>;
  /** Why none is shown. */
  readonly operatorMark: OperatorMark | null;
  readonly brand: Stated<string>;
  readonly maxHeight: Stated<Height>;
  readonly payment: Stated<Payment>;
  /** Undefined too for a word the site does not know. */
  readonly wheelchair: Stated<(typeof WHEELCHAIR)[number]>;
  /** In OpenStreetMap's words. */
  readonly cuisine: Stated<readonly string[]>;
  readonly phone: Stated<string>;
  readonly website: Stated<string>;
  /** The facts of its kind (`moreFacts`), empty where none is stated. */
  readonly more: MoreFacts | undefined;
  readonly note: Stated<string>;
  /** When the statement was last confirmed on the spot, else when its source last changed it; `read`, when we last read it. */
  readonly updated: Date | null;
  readonly read: Date | null;
};

/** A field by its reader: undefined where the answer has none, null where it states nothing the reader can take. */
const field = <T>(x: Row, name: string, read: (v: unknown) => T | null): Stated<T> => (x[name] === undefined ? undefined : read(x[name]));

function hoursOf(v: unknown): Hours | null {
  if (!isObj(v)) return null;
  const holidays = v["publicHolidays"];
  const exceptions = objs(v["exceptions"]).map((e): HoursException => {
    const [from, to] = [instant(e["from"]), instant(e["to"])];
    return from !== null && to !== null && typeof e["open"] === "boolean" ? { from, to, open: e["open"] } : { text: str(e["text"]) };
  });
  const times = objs(v["times"]).flatMap((t): DayHours[] => {
    const [from, to] = [str(t["from"]), str(t["to"])];
    return from === null || to === null ? [] : [{ days: strs(t["weekdays"]), holidays: t["publicHolidays"] === true, from, to }];
  });
  const always = v["alwaysOpen"] === true ? true : v["alwaysOpen"] === false && times.length > 0 ? false : null;
  const text = str(v["text"]);
  return always === null && text === null ? null : { always, times, holidays: holidays === "stated" || holidays === "closed" ? holidays : "unknown", exceptions, text };
}
function feeOf(v: unknown): Fee | null {
  if (!isObj(v)) return null;
  const fee = { charged: typeof v["charged"] === "boolean" ? v["charged"] : null, text: str(v["text"]), hours: str(v["hours"]), condition: str(v["condition"]) };
  return fee.charged === null && fee.text === null && fee.hours === null && fee.condition === null ? null : fee;
}
function stayOf(v: unknown): Stay | null {
  if (!isObj(v)) return null;
  const minutes = num(v["minutes"]);
  const stay = { unlimited: v["unlimited"] === true, minutes: minutes !== null && minutes > 0 ? minutes : null, text: str(v["text"]) };
  return stay.unlimited || stay.minutes !== null || stay.text !== null ? stay : null;
}
const positive = (v: unknown): number | null => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};
function heightOf(v: unknown): Height | null {
  if (!isObj(v)) return null;
  const centimetres = positive(v["centimetres"]);
  return v["unlimited"] === true ? { centimetres: null } : centimetres === null ? null : { centimetres };
}
function paymentOf(v: unknown): Payment | null {
  if (!isObj(v)) return null;
  const said = { accepted: strs(v["accepted"]), refused: strs(v["refused"]) };
  return said.accepted.length + said.refused.length === 0 ? null : said;
}
const listOf = (v: unknown): readonly string[] | null => (strs(v).length === 0 ? null : strs(v));
const wheelchairOf = (v: unknown): PlaceFacts["wheelchair"] => (v === null ? null : WHEELCHAIR.find((w) => w === v));
const moreOf = (v: unknown): MoreFacts => Object.fromEntries(Object.entries(objOf(v) ?? {}).filter((e): e is [string, string | number] => str(e[1]) !== null || num(e[1]) !== null));

/** "Street 1, 12345 Town" of its parts; null when none is stated. */
function addressText(street: unknown, no: unknown, zip: unknown, town: unknown): string | null {
  const join = (parts: readonly unknown[], by: string): string => parts.flatMap((p) => str(p) ?? []).join(by);
  return str([str(street) === null ? "" : join([street, no], " "), join([zip, town], " ")].filter((t) => t !== "").join(", "));
}
const plain = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** The address in its parts (`address`, or beside the row's other fields), and as its publisher writes it where that says anything else. */
function addressOf(x: Row): Stated<string> {
  const names = ["address", "addressText", "street", "zip", "town"];
  if (names.every((k) => x[k] === undefined)) return undefined;
  const a = objOf(x["address"]);
  const parts = a === null ? addressText(x["street"], x["houseNo"] ?? x["houseNumber"] ?? x["number"], x["zip"] ?? x["postcode"], x["town"] ?? x["place"]) : addressText(a["street"], a["number"], a["postcode"], a["place"]);
  const said = str(x["addressText"]);
  return parts === null || said === null ? (parts ?? said) : plain(parts).includes(plain(said)) ? parts : `${parts} · ${said}`;
}

/** Open or closed at `now`: a change the answer named and that has passed since leaves nothing known. */
function nowOf(x: Row, now: Date): PlaceFacts["now"] {
  const open = x["openingState"] === "open";
  if (!open && x["openingState"] !== "closed") return null;
  const next = instant(x[open ? "openUntil" : "opensAt"]);
  return next !== null && next <= now ? null : { open, next };
}

const OPENING = ["openingState", "openUntil", "opensAt", "openingHours"] as const;
/** The facts of the opening alone, for a row whose other facts its card says in a form of its own; none from an answer without the hours. */
export const openingOf = (x: Row, now: Date): PlaceFacts => factsOf(x["openingHours"] === undefined ? {} : Object.fromEntries(OPENING.map((k) => [k, x[k]])), now, "hours");

/** The kind of a group that holds one alone, whose rows do not state it. */
const KIND_OF: Readonly<Partial<Record<Group, string>>> = { carPark: "parking", fuel: "fuel", charging: "charging_station" };
const NAMING = ["name", "operator", "brand", "nearStreet"] as const;
/** The brand, but where what the place is called says it already. */
function brandOf(x: Row, called: Called): Stated<string> {
  const brand = str(x["brand"]);
  return brand !== null && plain(called.name ?? called.by ?? "").includes(plain(brand)) ? undefined : field(x, "brand", str);
}

/** The facts a row of an answer states. */
export function factsOf(x: Row, now: Date, group: Group): PlaceFacts {
  const called = calledOf(x, KIND_OF[group]);
  return {
    group,
    called: NAMING.every((k) => x[k] === undefined) ? null : called,
    rule: ruleOf(x),
    now: nowOf(x, now),
    hours: field(x, "openingHours", hoursOf),
    fee: field(x, "fee", feeOf),
    maxStay: field(x, "maxStay", stayOf),
    spaces: field(x, "capacityTotal", positive),
    bays: field(x, "capacityDisabled", count),
    address: addressOf(x),
    operator: field(x, "operator", str),
    operatorMark: operatorMarkOf(x),
    brand: brandOf(x, called),
    maxHeight: field(x, "maxHeight", heightOf),
    payment: field(x, "payment", paymentOf),
    wheelchair: wheelchairOf(x["wheelchair"]),
    cuisine: field(x, "cuisine", listOf),
    phone: field(x, "phone", str),
    website: field(x, "website", str),
    more: x["moreFacts"] === undefined ? undefined : moreOf(x["moreFacts"]),
    note: field(x, "note", str),
    updated: instant(x["factsStatedOn"]) ?? instant(x["factsUpdatedAt"]),
    read: instant(x["factsReadAt"]),
  };
}

export const WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
/** The hours of the same days as one entry, in the order of the week; and the days that have none. */
export function weekOf(times: readonly DayHours[]): { readonly open: readonly { readonly days: readonly number[]; readonly holidays: boolean; readonly spans: readonly string[] }[]; readonly closed: readonly number[] } {
  const open = new Map<string, { days: readonly number[]; holidays: boolean; spans: string[] }>();
  for (const t of times) {
    const days = arr(t.days).flatMap((d) => (WEEK as readonly unknown[]).indexOf(d)).filter((i) => i >= 0).sort((a, b) => a - b);
    const key = `${days.join()} ${String(t.holidays)}`;
    const same = open.get(key);
    if (same === undefined) open.set(key, { days, holidays: t.holidays, spans: [`${t.from}–${t.to}`] });
    else same.spans.push(`${t.from}–${t.to}`);
  }
  const all = [...open.values()].sort((a, b) => (a.days[0] ?? WEEK.length) - (b.days[0] ?? WEEK.length));
  return { open: all, closed: WEEK.map((_, i) => i).filter((i) => !all.some((o) => o.days.includes(i))) };
}
