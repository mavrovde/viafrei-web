/**
 * How a card shows the facts of a place, the same for every kind of place: the rule beside the name (`ruleHtml`), the one
 * or two lines its kind asks for (`nowHtml`, `table.ts`), and behind one tap all of them, with those that matter for the
 * kind and that its source does not state named as such (`factsHtml`).
 */
import { esc } from "@viafrei/design";
import { berlinWhen } from "../../blocks/common.js";
import { capital } from "../../blocks/context-block.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { berlinDayOf, calendarDay, TAGS } from "../../lib/dates.js";
import { numberFormat } from "../../lib/intl-formats.js";
import { moreFold } from "../../shared/folds.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import type { Lang } from "../../site/pages.js";
import { conditionHtml, daysText, durationText, isAlways, partsOf, saidHtml, timesText } from "./condition.js";
import { type PlaceFacts, weekOf } from "./facts.js";
import { websiteUrls } from "./graph.js";
import { cuisineText, listed, moreLabel, moreRows, moreSaid } from "./more.js";
import { placeName, placeNameHtml } from "./name.js";
import { ruleText, type Rule } from "./rule.js";
import { type FactName, linesOf, mayLack } from "./table.js";

/** Who may use the place, to stand right after its name; "" when nothing is stated. */
export function ruleHtml(lang: Lang, r: Rule): string {
  const said = ruleText(lang, r);
  return said === null ? "" : `<span class="pcard__rule">${esc(said)}</span>`;
}

/** Statements older than this many years are dated beside the line. */
const OLD_YEARS = 3;
/** How many kitchens a card's line names; the fold names all. */
const CUISINES_SHOWN = 3;

function openText(lang: Lang, f: PlaceFacts, now: Date): string | null {
  const c = BLOCKS_COPY[lang].facts;
  if (f.now === null) return null;
  const t = f.now.next === null ? null : berlinWhen(lang, f.now.next, now);
  if (!f.now.open) return t === null ? c.closed : fill(c.opens, { t });
  return t !== null ? fill(c.until, { t }) : f.hours?.always === true ? c.always : c.open;
}
const feeWord = (lang: Lang, charged: boolean | null | undefined): string | null => (typeof charged === "boolean" ? BLOCKS_COPY[lang].facts[charged ? "paid" : "free"] : null);
/** What using the place costs, in a word: a fee, none, a fee at times where all that is said of it are days and times, else one of them under conditions. */
function feeText(lang: Lang, f: PlaceFacts): string | null {
  const c = BLOCKS_COPY[lang].facts;
  const fee = f.fee ?? null;
  if (fee === null) return null;
  if (fee.charged !== null) return fee.charged && fee.hours !== null && !isAlways(fee.hours) ? c.paidAtTimes : feeWord(lang, fee.charged);
  if (fee.hours !== null) return isAlways(fee.hours) ? c.paid : c.paidAtTimes;
  const parts = fee.condition === null ? [] : (partsOf(fee.condition) ?? []);
  if (parts.length === 0 || parts.some((p) => p.value !== "yes" && p.value !== "no")) return null;
  // what holds all the time holds otherwise too
  const otherwise = (parts.find((p) => p.when !== null && isAlways(p.when)) ?? parts.find((p) => p.when === null))?.value;
  const under = parts.filter((p) => p.when !== null && !isAlways(p.when));
  if (under.every((p) => p.value === otherwise)) return feeWord(lang, otherwise === "yes");
  const due = under.filter((p) => p.value === "yes");
  if (otherwise === "yes" || due.length === 0) return c.freeAtTimes;
  return due.every((p) => timesText(lang, p.when ?? "") !== null) ? c.paidAtTimes : c.paidUnderConditions;
}
function stayWords(lang: Lang, f: PlaceFacts): string | null {
  const stay = f.maxStay ?? null;
  if (stay === null || stay.unlimited) return stay === null ? null : BLOCKS_COPY[lang].facts.unlimited;
  return stay.minutes === null ? null : durationText(lang, stay.minutes);
}
function heightText(lang: Lang, f: PlaceFacts): string | null {
  const h = f.maxHeight ?? null;
  if (h === null) return null;
  return h.centimetres === null ? BLOCKS_COPY[lang].facts.unlimited : numberFormat(TAGS[lang], { style: "unit", unit: "meter", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(h.centimetres / 100);
}
const PAY_NAMES: Readonly<Record<string, string>> = { girocard: "girocard", visa: "Visa", mastercard: "Mastercard", maestro: "Maestro", american_express: "American Express", apple_pay: "Apple Pay", google_pay: "Google Pay" };
const PAY_NAME_HTML: ReadonlyMap<string, string> = new Map(Object.entries(PAY_NAMES).map(([m, name]) => [m, nameHtml(name)]));
/** The means of payment, each name marked as one; one the site does not know is another one. */
function payHtml(lang: Lang, means: readonly string[]): string {
  const words: Readonly<Record<string, string>> = BLOCKS_COPY[lang].facts.word.payment;
  return listed(means.map((m) => PAY_NAME_HTML.get(m) ?? esc((Object.hasOwn(words, m) ? words[m] : undefined) ?? BLOCKS_COPY[lang].facts.word.payment.other)));
}

/** What a fact is called. */
function labelOf(lang: Lang, name: FactName): string {
  const c = BLOCKS_COPY[lang];
  const { label } = c.facts;
  const own: Partial<Record<FactName, string>> = { who: label.who, open: label.hours, fee: label.price, maxStay: label.maxStay, spaces: label.spaces, bays: label.bays, address: c.mw.ask.address, operator: c.place.chargingFilter.operator };
  return own[name] ?? moreLabel(lang, name) ?? "";
}

/** A fact in few words for a card's line, as markup; null where it is not stated, or says nothing one can choose by. */
function shortHtml(lang: Lang, f: PlaceFacts, name: FactName, now: Date): string | null {
  const c = BLOCKS_COPY[lang];
  const said = (t: string | null): string | null => (t === null ? null : esc(capital(lang, t)));
  const named = (t: string | null): string | null => (t === null ? null : esc(`${capital(lang, labelOf(lang, name))}: ${t}`));
  switch (name) {
    case "open": return said(openText(lang, f, now));
    case "fee": {
      const word = said(feeText(lang, f));
      // words beside "free" may take it back ("free up to 1 h only"); one word alone says the same again
      const text = f.fee?.charged === false ? f.fee.text : null;
      return word === null || text === null || !/\S\s+\S/u.test(text) ? word : `${word} · ${saidHtml(lang, text)}`;
    }
    case "maxStay": return f.maxStay?.unlimited === true ? null : named(stayWords(lang, f));
    case "maxHeight": return (f.maxHeight?.centimetres ?? null) === null ? null : named(heightText(lang, f));
    case "spaces": return (f.spaces ?? null) === null ? null : esc(fill(c.place.parking.spaces, { n: f.spaces ?? 0 }));
    case "bays": return (f.bays ?? 0) === 0 ? null : named(numberFormat(TAGS[lang]).format(f.bays ?? 0));
    case "wheelchair": return (f.wheelchair ?? null) === null ? null : named(c.facts.value[f.wheelchair ?? "no"]);
    case "payment": return (f.payment?.accepted.length ?? 0) === 0 ? null : `${esc(capital(lang, labelOf(lang, name)))}: ${payHtml(lang, f.payment?.accepted ?? [])}`;
    case "cuisine": return named(cuisineText(lang, f.cuisine ?? [], CUISINES_SHOWN));
    case "brand": return (f.brand ?? null) === null ? null : nameHtml(f.brand ?? "");
    case "who":
    case "operator":
    case "address": return null;
    default: {
      const v = f.more?.[name];
      const more = v === undefined ? null : moreSaid(lang, name, v);
      if (more === null || ("flag" in more && more.flag === "no")) return null;
      const label = esc(capital(lang, labelOf(lang, name)));
      return "html" in more ? `${label}: ${more.html}` : more.flag === "yes" ? label : `${label}: ${esc(c.facts.value[more.flag])}`;
    }
  }
}

/** Whether the statement is older than `OLD_YEARS`. */
function isOld(f: PlaceFacts, now: Date): boolean {
  const today = berlinDayOf(now);
  return f.updated !== null && berlinDayOf(f.updated) < `${String(Number(today.slice(0, 4)) - OLD_YEARS)}${today.slice(4)}`;
}
/** The lines under the name: whether one can go there now and may, then what helps to choose, each fact its source states; the last with their year when they are old. */
export function nowHtml(lang: Lang, f: PlaceFacts, now: Date): string {
  const { now: first, choose } = linesOf(f.group);
  const lines = [first, choose].map((names) => names.flatMap((n) => shortHtml(lang, f, n, now) ?? [])).filter((l) => l.length > 0);
  const last = lines.at(-1);
  if (last === undefined) return "";
  if (f.updated !== null && isOld(f, now)) last.push(esc(`${BLOCKS_COPY[lang].facts.label.updated}: ${berlinDayOf(f.updated).slice(0, 4)}`));
  return lines.map((l) => `<span class="pcard__sub pcard__now">${l.join(" · ")}</span>`).join("");
}

/** When a closed place opens again, "closed, opens 06:00"; null when its hours do not say it. */
export const closedText = (lang: Lang, f: PlaceFacts, now: Date): string | null => (f.now?.open === false && f.now.next !== null ? openText(lang, f, now) : null);

function hoursHtml(lang: Lang, f: PlaceFacts, now: Date): string | null {
  const h = f.hours ?? null;
  if (h === null) return null;
  const c = BLOCKS_COPY[lang].facts;
  const exceptions = [...new Set(h.exceptions.map((e) => ("text" in e ? (e.text === null ? esc(c.exceptionUnread) : saidHtml(lang, e.text)) : esc(`${berlinWhen(lang, e.from, now)} – ${berlinWhen(lang, e.to, now)}: ${e.open ? c.open : c.closed}`))))];
  if (h.always === null) return [h.text === null ? "" : saidHtml(lang, h.text), ...exceptions].filter((t) => t !== "").join("<br>");
  if (h.always) return [esc(c.always), ...exceptions].join("<br>");
  const week = weekOf(h.times);
  const lines = week.open.map((o) => `${[o.days.length === 0 ? "" : daysText(lang, o.days), o.holidays ? c.holidays : ""].filter((t) => t !== "").join(", ")} ${o.spans.join(", ")}`);
  const closed = week.closed.length === 0 ? [] : [fill(c.daysClosed, { days: daysText(lang, week.closed) })];
  const holidays = h.holidays === "stated" ? [] : [h.holidays === "closed" ? c.holidaysClosed : c.holidaysUnknown];
  return [...[...lines, ...closed, ...holidays].map((s) => esc(s)), ...exceptions].join("<br>");
}
function feeHtml(lang: Lang, f: PlaceFacts): string | null {
  const fee = f.fee ?? null;
  if (fee === null) return null;
  // a condition says itself what holds otherwise
  const word = fee.condition === null ? feeWord(lang, fee.charged) : null;
  const { free, paid } = BLOCKS_COPY[lang].facts;
  const charge = (v: string): string | null => (v === "yes" ? esc(paid) : v === "no" ? esc(free) : null);
  const times = fee.hours === null ? null : timesText(lang, fee.hours);
  return [word, fee.text === null ? null : saidHtml(lang, fee.text), fee.hours === null ? null : times === null ? saidHtml(lang, fee.hours) : esc(times), fee.condition === null ? null : conditionHtml(lang, fee.condition, charge)].filter((t) => t !== null).join(" · ");
}
function stayHtml(lang: Lang, f: PlaceFacts): string | null {
  const words = stayWords(lang, f);
  const text = f.maxStay?.text ?? null;
  return words !== null ? esc(words) : text === null ? null : saidHtml(lang, text);
}

/** A number to call; as text where it holds no digits to dial. */
export function phoneHtml(phone: string): string {
  // the "(0)" after a country code is not dialled with it
  const digits = phone.replace(/^(\s*(?:\+|00)[\d ]*)\(0\)/u, "$1").replace(/[^\d+]/gu, "");
  return digits === "" ? esc(phone) : `<a href="tel:${digits}" translate="no">${esc(phone)}</a>`;
}

/** Its numbers, one or several. */
const phonesHtml = (phones: string): string => phones.split(";").map((p) => p.trim()).filter((p) => p !== "").map(phoneHtml).join(", ");
/** Its web pages, each by its host; null where none is an address of the web. */
function websitesHtml(stated: string): string | null {
  const links = websiteUrls(stated).map((url) => `<a href="${esc(url)}" rel="nofollow noopener noreferrer" translate="no">${esc(new URL(url).host.replace(/^www\./u, ""))}</a>`);
  return links.length === 0 ? null : links.join(", ");
}
function paymentHtml(lang: Lang, f: PlaceFacts): string {
  const { accepted = [], refused = [] } = f.payment ?? {};
  return [accepted.length === 0 ? "" : payHtml(lang, accepted), refused.length === 0 ? "" : fillHtml(BLOCKS_COPY[lang].facts.refused, { list: payHtml(lang, refused) })].filter((t) => t !== "").join(" · ");
}

/** A fact as the fold lists it: `html` null, its source does not state it; undefined, the answer does not have it, or says it in no word the site knows. `name`: its name in the table, for one that a kind may ask for. */
type Line = { readonly name?: FactName; readonly label: string; readonly html: string | null | undefined };
const shown = <T>(v: T | null | undefined, html: (v: T) => string | null): string | null | undefined => (v === undefined ? undefined : v === null ? null : (html(v) ?? undefined));

/**
 * Every fact behind one tap, then the names of those that matter for the kind and are not stated. A telephone and a website
 * are never named as missing: an answer leaves some out that are stated. "" where nothing is stated but what the card says
 * already: the rule beside the name, and when the record was read. The line to tap names the place for a screen reader, which
 * lists the folds of a page without the names above them. `title`: our own word for it, where it is no place of its own.
 */
export function factsHtml(lang: Lang, f: PlaceFacts, now: Date, title: string | null = null): string {
  const c = BLOCKS_COPY[lang];
  const { label, name: names } = c.facts;
  const nf = (n: number): string => esc(numberFormat(TAGS[lang]).format(n));
  const line = (name: FactName, html: string | null | undefined): Line => ({ name, label: labelOf(lang, name), html });
  const facts: readonly Line[] = [
    line("open", shown(f.hours, () => hoursHtml(lang, f, now))),
    line("fee", shown(f.fee, () => feeHtml(lang, f))),
    line("payment", shown(f.payment, () => paymentHtml(lang, f))),
    line("maxStay", shown(f.maxStay, () => stayHtml(lang, f))),
    line("maxHeight", shown(f.maxHeight, () => esc(heightText(lang, f) ?? ""))),
    line("spaces", shown(f.spaces, nf)),
    line("bays", shown(f.bays, (n) => (n === 0 ? esc(c.facts.none) : nf(n)))),
    line("cuisine", shown(f.cuisine, (v) => { const t = cuisineText(lang, v); return t === null ? null : esc(t); })),
    line("wheelchair", shown(f.wheelchair, (w) => esc(c.facts.value[w]))),
    ...moreRows(lang, f.more ?? {}),
    line("address", shown(f.address, nameHtml)),
    line("operator", shown(f.operator, nameHtml)),
    line("brand", shown(f.brand, nameHtml)),
    { label: names.phone, html: shown(f.phone, phonesHtml) ?? undefined },
    { label: names.website, html: shown(f.website, websitesHtml) ?? undefined },
    { label: label.note, html: shown(f.note, (t) => saidHtml(lang, t)) ?? undefined },
  ];
  if (facts.every((x) => (x.html ?? null) === null)) return "";
  const said = ruleText(lang, f.rule);
  const who = line("who", said !== null ? esc(said) : f.rule.who === null ? null : undefined);
  const day = (d: Date): string => esc(calendarDay(berlinDayOf(d), lang));
  const dated: readonly Line[] = f.updated !== null ? [{ label: label.updated, html: day(f.updated) }] : f.read !== null ? [{ label: label.read, html: day(f.read) }] : [];
  const { now: first, choose, asks } = linesOf(f.group);
  const asked: readonly FactName[] = [...first, ...choose, ...asks];
  const all = [who, ...facts, ...dated];
  const rows = all.flatMap((x) => (typeof x.html === "string" ? [`<div><dt>${esc(capital(lang, x.label))}</dt><dd>${x.html}</dd></div>`] : []));
  const { more } = f;
  const unstated = (n: FactName): boolean => {
    const own = all.find((x) => x.name === n);
    // one of `moreFacts`: not stated where the answer has such facts and this one is not among them
    return own === undefined ? more !== undefined && more[n] === undefined : own.html === null;
  };
  const missing = [...new Set(asked)].filter((n) => !mayLack.has(n) && unstated(n)).map((n) => labelOf(lang, n)).join(", ");
  const whose = title !== null ? esc(title) : placeName(lang, f.called) === null ? "" : placeNameHtml(lang, f.called);
  const summary = esc(c.facts.more) + (whose === "" ? "" : `<span class="visually-hidden">: ${whose}</span>`);
  return moreFold(summary, `<dl class="pfacts">${rows.join("")}</dl>${missing === "" ? "" : `<p class="pcard__note">${esc(fill(c.facts.notStated, { list: missing }))}</p>`}`, "pfold");
}
