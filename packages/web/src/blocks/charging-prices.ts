/**
 * What charging costs (viafrei-api#545, `ChargePoint.prices` since API 2.28.0): the price per kWh with the fees beside it,
 * the start fee, a price per minute and the blocking fee with its cap and the moment its minutes count from. Every amount
 * is said as published, with its tax as the operator states it. A fee not published is not said, never as nought or
 * "free", and no total is worked out; one the answer only says to exist (`furtherFee`) is said so, so that the price per
 * kWh never stands alone beside it.
 */
import { esc } from "@viafrei/design";
import { TAGS } from "../lib/dates.js";
import { dateTimeFormat, numberFormat } from "../lib/intl-formats.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen } from "./common.js";
import { BLOCKS_COPY, fill, plural } from "./copy.js";
import { ORIGINAL_LANG, pageWords } from "../i18n/original.js";
import { translatedHtml, translationOf, translationsNote, type MessageTranslation } from "../shared/translation.js";
import { isObj, num, objs, oneLine } from "../shared/json.js";

type Obj = Readonly<Record<string, unknown>>;
const at = (v: unknown): Date | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

type Amount = { readonly amount: number; readonly currency: string; readonly tax: string };
type OwnText = { readonly text: string; readonly lang: string };
type TimeFee = {
  readonly perMinute: Amount;
  readonly cap: number | null;
  readonly from: number | null;
  readonly to: number | null;
  readonly countsFrom: string;
  readonly hours: readonly { readonly from: string; readonly to: string; readonly days: readonly string[]; readonly utc: boolean }[];
  readonly validFrom: Date | null;
  readonly validUntil: Date | null;
  /** The operator's own sentence, in each language it wrote; `translation`: of the German one, where the API made one. */
  readonly texts: readonly OwnText[];
  readonly translation: MessageTranslation | null;
};
/** One charge point's published prices. */
export type Prices = { readonly perKwh: Amount | null; readonly perMinute: Amount | null; readonly perSession: Amount | null; readonly timeFees: readonly TimeFee[]; readonly updatedAt: Date | null; /** A fee is published beside the price per kWh (`furtherFee`), and none of those named here is it. */ readonly further: boolean };

function amountOf(v: unknown): Amount | null {
  const amount = isObj(v) ? num(v["amount"]) : null;
  const currency = isObj(v) ? oneLine(v["currency"]) : null;
  return !isObj(v) || amount === null || currency === null ? null : { amount, currency, tax: oneLine(v["tax"]) ?? "" };
}

const ownText = (v: Obj): OwnText | null => {
  const [text, lang] = [oneLine(v["text"]), oneLine(v["language"])];
  return text === null || lang === null ? null : { text, lang };
};

function timeFeeOf(v: Obj): TimeFee | null {
  const perMinute = amountOf(v["perMinute"]);
  if (perMinute === null) return null;
  return {
    perMinute, cap: num(v["capAmount"]), from: num(v["fromMinute"]), to: num(v["toMinute"]), countsFrom: oneLine(v["countsFrom"]) ?? "",
    hours: objs(v["hours"]).flatMap((h) => {
      const [from, to] = [oneLine(h["from"]), oneLine(h["to"])];
      return from === null || to === null ? [] : [{ from, to, days: Array.isArray(h["days"]) ? h["days"].filter((d): d is string => typeof d === "string") : [], utc: h["zone"] === "utc" }];
    }),
    validFrom: at(v["validFrom"]), validUntil: at(v["validUntil"]),
    texts: objs(v["texts"]).flatMap((x) => ownText(x) ?? []),
    translation: translationOf(v["textTranslation"]),
  };
}

/** The prices of a charge point's `prices`; null where the answer carries none it can say. `furtherFee`: the point's. */
export function pricesOf(v: unknown, furtherFee: unknown): Prices | null {
  if (!isObj(v)) return null;
  const p = { perKwh: amountOf(v["perKwh"]), perMinute: amountOf(v["perMinute"]), perSession: amountOf(v["perSession"]), timeFees: objs(v["timeFees"]).flatMap((f) => timeFeeOf(f) ?? []), updatedAt: at(v["updatedAt"]) };
  const further = furtherFee === true && p.perMinute === null && p.perSession === null && p.timeFees.length === 0;
  return p.perKwh === null && p.perMinute === null && p.perSession === null && p.timeFees.length === 0 ? null : { ...p, further };
}

/** An amount as published, to its six decimals; at least the cents. */
export function money(lang: Lang, amount: number, currency: string): string {
  const digits = { minimumFractionDigits: 2, maximumFractionDigits: 6 };
  if (!/^[A-Z]{3}$/u.test(currency)) return `${numberFormat(TAGS[lang], digits).format(amount)} ${currency}`;
  return numberFormat(TAGS[lang], { style: "currency", currency, ...digits }).format(amount);
}

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
/** A weekday in the page's short form; a word that is none as it is. */
function dayText(lang: Lang, day: string): string {
  const i = DAYS.indexOf(day);
  // 1 January 2024 was a Monday
  return i < 0 ? day : dateTimeFormat(TAGS[lang], { timeZone: "UTC", weekday: "short" }).format(new Date(Date.UTC(2024, 0, 1 + i)));
}

/** From and until which minute a fee runs; what the minutes count from only where the operator says it, "" where it says neither. */
function minutesText(lang: Lang, f: TimeFee): string {
  const c = BLOCKS_COPY[lang].place.charging.prices;
  const known = f.countsFrom === "end_of_charging" ? c.afterEnd : f.countsFrom === "start_of_charging" ? c.afterStart : null;
  const w = known === null ? { from: c.atFrom, to: c.atTo, span: c.atSpan } : { from: c.lastFrom, to: c.lastTo, span: c.lastSpan };
  const v = { a: f.from ?? "", b: f.to ?? "" };
  const m = f.from !== null && f.to !== null ? fill(w.span, v) : f.from !== null ? fill(w.from, v) : f.to !== null ? fill(w.to, v) : "";
  return known === null ? m : fill(known, { m }).trim();
}

/** The operator's own sentence: in the page's language, else its translation, marked as one with what it owes, else its German, else any it wrote. */
function ownSentence(lang: Lang, f: TimeFee): string {
  const own = f.texts.find((t) => t.lang === lang);
  const german = f.texts.find((t) => t.lang === ORIGINAL_LANG);
  const x = own ?? german ?? f.texts[0];
  if (x === undefined) return "";
  const words = own === undefined && german !== undefined ? pageWords(lang, german.text, f.translation) : null;
  const html =
    words?.by === "translation" ? `${translatedHtml(lang, esc(words.text))} <small>(${translationsNote(lang, [f.translation]) ?? ""})</small>` : x.lang === lang ? esc(x.text) : `<span lang="${esc(x.lang)}">${esc(x.text)}</span>`;
  return esc(fill(BLOCKS_COPY[lang].place.charging.prices.operator, { text: "\u0000" })).replace("\u0000", () => html);
}

/**
 * What a price says of the tax: a point's fee as its operator states it (`tax`: included, excluded, not_stated), a
 * charging place's price by its `basis` (gross, net, not_stated). Whatever else an answer holds is a tax not stated,
 * never a price with or without it.
 */
export function taxWords(lang: Lang, stated: string): string {
  const c = BLOCKS_COPY[lang].place.charging.prices;
  if (stated === "included" || stated === "gross") return c.included;
  return stated === "excluded" || stated === "net" ? c.excluded : c.taxUnknown;
}

/**
 * One point's prices in one line: "0,62 €/kWh inkl. USt, dazu 0,10 € je Minute ab 120 Minuten nach Ladeende, höchstens
 * 20,00 € · Preisstand …". `from`: another point of the site costs another price per kWh; `feesDiffer`: another's fees
 * differ. The tax stands with each amount that states another than the one before. `whole`: the operator's sentence
 * always (the site's own page); else only where it alone says what the minutes count from.
 */
function pricesHtml(lang: Lang, p: Prices, o: { readonly from: boolean; readonly feesDiffer: boolean; readonly whole: boolean }, now: Date): string {
  const c = BLOCKS_COPY[lang].place.charging.prices;
  let last: string | null = null;
  const tax = (a: Amount): string => {
    const words = taxWords(lang, a.tax);
    if (words === last) return "";
    last = words;
    return ` ${words}`;
  };
  const m = (a: Amount): string => money(lang, a.amount, a.currency);
  const minute = (a: Amount): string => `${fill(c.minute, { p: m(a) })}${tax(a)}`;
  const kwh = p.perKwh === null ? null : `${o.from ? fill(c.from, { p: `${m(p.perKwh)}/kWh` }) : `${m(p.perKwh)}/kWh`}${tax(p.perKwh)}`;
  const fees = [
    ...(p.perSession === null ? [] : [esc(`${fill(c.session, { p: m(p.perSession) })}${tax(p.perSession)}`)]),
    ...(p.perMinute === null ? [] : [esc(minute(p.perMinute))]),
    ...p.timeFees.map((f) => {
      const hours = f.hours.map((h) => {
        const span = `${h.days.length === 0 ? "" : `${h.days.map((d) => dayText(lang, d)).join(", ")} `}${h.from}–${h.to}`;
        return h.utc ? fill(c.utc, { h: span }) : span;
      }).join("; ");
      return [
        esc([minute(f.perMinute), minutesText(lang, f)].filter((x) => x !== "").join(" ")),
        f.cap === null ? "" : esc(fill(c.cap, { p: money(lang, f.cap, f.perMinute.currency) })),
        esc(hours),
        f.validFrom === null || f.validFrom.getTime() <= now.getTime() ? "" : esc(fill(c.validFrom, { t: berlinWhen(lang, f.validFrom, now) })),
        f.validUntil === null ? "" : esc(fill(c.validUntil, { t: berlinWhen(lang, f.validUntil, now) })),
        o.whole || f.countsFrom === "not_stated" ? ownSentence(lang, f) : "",
      ].filter((x) => x !== "").join(", ");
    }),
  ];
  // the operator publishes a fee the answer does not name: said to exist, never left out
  const further = p.further ? `, ${esc(c.further)}` : "";
  const said = kwh === null ? fees.join("; ") : `<strong>${esc(kwh)}</strong>${fees.length === 0 ? "" : `, ${esc(fill(c.plus, { fees: "\u0000" })).replace("\u0000", () => fees.join("; "))}`}${further}`;
  return [said, o.feesDiffer ? esc(c.differ) : "", esc(p.updatedAt === null ? c.noStand : fill(c.stand, { t: berlinWhen(lang, p.updatedAt, now) }))].filter((x) => x !== "").join(" · ");
}

/** The prices that are charged at `now` or will be: without a time fee whose validity has ended; null when nothing is left. */
function chargedNow(p: Prices, now: Date): Prices | null {
  const timeFees = p.timeFees.filter((f) => f.validUntil === null || f.validUntil.getTime() > now.getTime());
  return p.perKwh === null && p.perMinute === null && p.perSession === null && timeFees.length === 0 ? null : { ...p, timeFees };
}

const feesKey = (p: Prices): string => JSON.stringify([p.perSession, p.perMinute, p.timeFees, p.further]);
const kwhOf = (p: Prices): number => p.perKwh?.amount ?? Infinity;

/**
 * A charging block's price line; "" where no point states a price. On a card all prices of the point with the lowest
 * price per kWh, never mixed with another's, and whether others differ; on the site's own page (`whole`) a line per
 * different price, with the number of points it is for, when there is more than one.
 */
export function pricesLine(lang: Lang, points: readonly { readonly prices: Prices | null }[], whole: boolean, now: Date): string {
  const priced = points.flatMap((p) => (p.prices === null ? [] : (chargedNow(p.prices, now) ?? []))).sort((a, b) => kwhOf(a) - kwhOf(b));
  const [first] = priced;
  if (first === undefined) return "";
  const line = (html: string): string => `<div class="evst__data evst__price">${html}</div>`;
  if (!whole) return line(pricesHtml(lang, first, { from: priced.some((p) => p.perKwh !== null && p.perKwh.amount !== first.perKwh?.amount), feesDiffer: priced.some((p) => feesKey(p) !== feesKey(first)), whole }, now));
  const groups = new Map<string, { readonly p: Prices; n: number }>();
  for (const p of priced) {
    const key = JSON.stringify(p);
    const g = groups.get(key) ?? { p, n: 0 };
    g.n += 1;
    groups.set(key, g);
  }
  const k = BLOCKS_COPY[lang].place.charging;
  return [...groups.values()].map(({ p, n }) => {
    const html = pricesHtml(lang, p, { from: false, feesDiffer: false, whole }, now);
    return line(n === points.length ? html : esc(fill(k.prices.points, { points: plural(lang, k.points, n), prices: "\u0000" })).replace("\u0000", () => html));
  }).join("");
}
