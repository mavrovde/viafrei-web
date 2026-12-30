/**
 * How a card shows the facts of a place, the same for every kind of place: the rule beside the name (`ruleHtml`), a line
 * with the one or two that matter now (`nowHtml`), and behind one tap all of them, with those its source does not state
 * named as such (`factsHtml`).
 */
import { esc } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { capital } from "../../blocks/context-block.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { showsOriginal } from "../../i18n/original.js";
import { berlinDayOf, calendarDay, TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { moreFold } from "../../shared/folds.js";
import { nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { type PlaceFacts, WEEK, weekOf } from "./facts.js";
import { ruleText, type Rule } from "./rule.js";

/** Who may use the place, to stand right after its name; "" when nothing is stated. */
export function ruleHtml(lang: Lang, r: Rule): string {
  const said = ruleText(lang, r);
  return said === null ? "" : `<span class="pcard__rule">${esc(said)}</span>`;
}

/** How many of the facts the line under the name says. */
const NOW_FACTS = 2;
/** Statements older than this many years are dated beside the line. */
const OLD_YEARS = 3;

function openText(lang: Lang, f: PlaceFacts, now: Date): string | null {
  const c = BLOCKS_COPY[lang].facts;
  if (f.now === null) return null;
  const t = f.now.next === null ? null : berlinWhen(lang, f.now.next, now);
  if (!f.now.open) return t === null ? c.closed : fill(c.opens, { t });
  return t !== null ? fill(c.until, { t }) : f.hours?.always === true ? c.always : c.open;
}
const feeWord = (lang: Lang, charged: boolean | null | undefined): string | null => (typeof charged === "boolean" ? BLOCKS_COPY[lang].facts[charged ? "paid" : "free"] : null);
function stayWords(lang: Lang, f: PlaceFacts): string | null {
  const stay = f.maxStay ?? null;
  if (stay === null || stay.unlimited) return stay === null ? null : BLOCKS_COPY[lang].facts.unlimited;
  if (stay.minutes === null) return null;
  const [n, unit] = stay.minutes % 1440 === 0 ? [stay.minutes / 1440, "day"] : stay.minutes % 60 === 0 ? [stay.minutes / 60, "hour"] : [stay.minutes, "minute"];
  return numberFormat(TAGS[lang], { style: "unit", unit, unitDisplay: "long" }).format(n);
}

/** The line under the name: whether it is open and until when, the price, the longest stay, the first two stated; with their year when they are old. */
export function nowHtml(lang: Lang, f: PlaceFacts, now: Date): string {
  const stay = f.maxStay?.unlimited === true ? null : stayWords(lang, f);
  const said = [openText(lang, f, now), feeWord(lang, f.fee?.charged), stay === null ? null : `${BLOCKS_COPY[lang].facts.label.maxStay}: ${stay}`].filter((t) => t !== null).slice(0, NOW_FACTS);
  if (said.length === 0) return "";
  const year = f.updated === null ? null : Number(berlinDayOf(f.updated).slice(0, 4));
  const dated = year !== null && Number(berlinDayOf(now).slice(0, 4)) - year > OLD_YEARS ? [`${BLOCKS_COPY[lang].facts.label.updated}: ${String(year)}`] : [];
  return `<span class="pcard__sub pcard__now">${esc([...said, ...dated].map((t) => capital(lang, t)).join(" · "))}</span>`;
}

/** When a closed place opens again, "closed, opens 06:00"; null when its hours do not say it. */
export const closedText = (lang: Lang, f: PlaceFacts, now: Date): string | null => (f.now?.open === false && f.now.next !== null ? openText(lang, f, now) : null);

/** A publisher's own words, mostly German: quoted, and marked as German on a page in another language. */
export const saidHtml = (lang: Lang, text: string): string => (showsOriginal(lang) ? `„${esc(text)}“` : `<q lang="de">${esc(text)}</q>`);

/** "Mo–Fr", "Mo, Mi": days that follow each other as a span, from three on. */
function daysText(lang: Lang, days: readonly number[]): string {
  const { days: words } = BLOCKS_COPY[lang].place.rc.streetParking;
  const word = (i: number): string => words[(["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const)[i] ?? "daily"];
  if (days.length === WEEK.length) return words.daily;
  const runs: number[][] = [];
  for (const d of days) {
    const last = runs.at(-1);
    if (last !== undefined && last.at(-1) === d - 1) last.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length > 2 ? `${word(r[0] ?? 0)}–${word(r.at(-1) ?? 0)}` : r.map(word).join(", "))).join(", ");
}

function hoursHtml(lang: Lang, f: PlaceFacts, now: Date): string | null {
  const h = f.hours ?? null;
  if (h === null) return null;
  const c = BLOCKS_COPY[lang].facts;
  const exceptions = h.exceptions.map((e) => ("text" in e ? saidHtml(lang, e.text) : esc(`${berlinWhen(lang, e.from, now)} – ${berlinWhen(lang, e.to, now)}: ${e.open ? c.open : c.closed}`)));
  if (h.always === null) return [h.text === null ? "" : saidHtml(lang, h.text), ...exceptions].filter((t) => t !== "").join("<br>");
  if (h.always) return [esc(c.always), ...exceptions].join("<br>");
  const week = weekOf(h.times);
  const lines = week.open.map((o) => `${[o.days.length === 0 ? "" : daysText(lang, o.days), o.holidays ? c.holidays : ""].filter((t) => t !== "").join(", ")} ${o.spans.join(", ")}`);
  const closed = week.closed.length === 0 ? [] : [fill(c.daysClosed, { days: daysText(lang, week.closed) })];
  const holidays = h.holidays === "stated" ? [] : [h.holidays === "closed" ? c.holidaysClosed : c.holidaysUnknown];
  return [...[...lines, ...closed, ...holidays].map(esc), ...exceptions].join("<br>");
}
function feeHtml(lang: Lang, f: PlaceFacts): string | null {
  const fee = f.fee ?? null;
  if (fee === null) return null;
  const word = feeWord(lang, fee.charged);
  return [word === null ? "" : esc(word), ...[fee.text, fee.hours].map((t) => (t === null ? "" : saidHtml(lang, t)))].filter((t) => t !== "").join(" · ");
}
function stayHtml(lang: Lang, f: PlaceFacts): string | null {
  const words = stayWords(lang, f);
  const text = f.maxStay?.text ?? null;
  return words !== null ? esc(words) : text === null ? null : saidHtml(lang, text);
}

/** A number to call; as text where it holds no digits to dial. */
export function phoneHtml(phone: string): string {
  const digits = phone.replace(/\(0\)|[^\d+]/gu, "");
  return digits === "" ? esc(phone) : `<a href="tel:${digits}" translate="no">${esc(phone)}</a>`;
}
/** A website by its host; null for an address that is none. */
function websiteHtml(address: string): string | null {
  const url = URL.canParse(address) ? new URL(address) : null;
  return url === null || !/^https?:$/u.test(url.protocol) ? null : `<a href="${esc(url.href)}" rel="nofollow noopener noreferrer" translate="no">${esc(url.host.replace(/^www\./u, ""))}</a>`;
}

/** A fact as the fold lists it: `html` null, its source does not state it; undefined, the answer does not have it. */
type Line = { readonly label: string; readonly html: string | null | undefined };
const shown = <T>(v: T | null | undefined, html: (v: T) => string | null): string | null | undefined => (v === undefined ? undefined : v === null ? null : html(v));

/**
 * Every fact behind one tap, then the names of those not stated. "" where nothing is stated but what the card says already:
 * the rule beside the name, and when the record was read.
 */
export function factsHtml(lang: Lang, f: PlaceFacts, now: Date): string {
  const c = BLOCKS_COPY[lang];
  const { label } = c.facts;
  const nf = (n: number, digits = 0): string => esc(numberFormat(TAGS[lang], { minimumFractionDigits: digits, maximumFractionDigits: 2 }).format(n));
  const facts: readonly Line[] = [
    { label: label.hours, html: shown(f.hours, () => hoursHtml(lang, f, now)) },
    { label: label.price, html: shown(f.fee, () => feeHtml(lang, f)) },
    { label: label.maxStay, html: shown(f.maxStay, () => stayHtml(lang, f)) },
    { label: label.maxHeight, html: shown(f.maxHeightM, (m) => `${nf(m, 2)} m`) },
    { label: label.spaces, html: shown(f.spaces, nf) },
    { label: label.bays, html: shown(f.bays, (n) => (n === 0 ? esc(c.facts.none) : nf(n))) },
    { label: c.mw.ask.address, html: shown(f.address, nameHtml) },
    { label: c.place.chargingFilter.operator, html: shown(f.operator, nameHtml) },
    { label: label.phone, html: shown(f.phone, phoneHtml) },
    { label: label.website, html: shown(f.website, websiteHtml) },
    { label: label.wheelchair, html: shown(f.wheelchair, (w) => esc(c.facts.wheelchair[w])) },
    { label: label.note, html: shown(f.note, (t) => saidHtml(lang, t)) },
  ];
  if (facts.every((x) => (x.html ?? null) === null)) return "";
  const said = ruleText(lang, f.rule);
  const who: Line = { label: label.who, html: said !== null ? esc(said) : f.rule.who === null ? null : undefined };
  const day = (d: Date): string => esc(calendarDay(berlinDayOf(d), lang));
  const dated: readonly Line[] = f.updated !== null ? [{ label: label.updated, html: day(f.updated) }] : f.read !== null ? [{ label: label.read, html: day(f.read) }] : [];
  const all = [who, ...facts, ...dated];
  const rows = all.flatMap((x) => (typeof x.html === "string" ? [`<div><dt>${esc(x.label)}</dt><dd>${x.html}</dd></div>`] : []));
  const missing = all.filter((x) => x.html === null).map((x) => x.label).join(", ");
  return moreFold(esc(c.facts.more), `<dl class="pfacts">${rows.join("")}</dl>${missing === "" ? "" : `<p class="pcard__note">${esc(fill(c.facts.notStated, { list: missing }))}</p>`}`, "pfold");
}
