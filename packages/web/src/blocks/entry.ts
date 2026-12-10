/**
 * One road situation as a driver reads it (viafrei-web#13): the main app's entry (its shared entry renderer) by
 * meaning, written from viafrei-api's RoadSituation, in one order on every page that lists situations — the motorway,
 * exit and place pages alike:
 *
 *   1. where — the junction pair or the one junction the answer names, then the town and the Land;
 *   2. which direction — the carriageway's signed destination, as published;
 *   3. when — start and end with the weekday, and a relative hint;
 *   4. what it means for a driver — the published closure, lanes and delay only, never guessed;
 *   5. what it is — the situation's kind in the page's words;
 *
 * then the map link, the source, and the publisher's own wording once (German, marked so on a translated page).
 * The words are the main app's entry words (`BLOCKS_COPY.entries`); nothing here is a second translation.
 */
import { esc } from "@viafrei/design";
import { mapLink } from "./map-app.js";
import { dateTimeFormat, relativeTimeFormat } from "../lib/intl-formats.js";
import { TAGS } from "../lib/dates.js";
import type { Lang } from "../site/pages.js";
import { ROUTE_WORDS } from "../site/slug.js";
import { BLOCKS_COPY, fill } from "./copy.js";

/** The released RoadSituation's fields the entry reads, `state` and `town` among them. */
export type Situation = {
  readonly id: string;
  readonly kind: "closure" | "roadworks" | "jam" | "accident" | "hazard" | "restriction" | "weather" | "other";
  readonly direction: "north" | "east" | "south" | "west" | "both" | "unknown";
  readonly directionText: string | null;
  readonly location: { readonly lat: number; readonly lon: number } | null;
  readonly validity: { readonly from: string; readonly until: string | null };
  readonly lanes: { readonly closed: number | null; readonly total: number | null } | null;
  readonly delayMin: number | null;
  readonly headline: string;
  readonly description: string | null;
  readonly textLanguage: string;
  /**
   * Release A: on a page asked in another language than German, whether headline and description are in it (`done`),
   * still German while the API's translation is being made (`pending`), or German for good (`none`). Absent: as `done`.
   */
  readonly translation?: "done" | "pending" | "none";
  readonly blocked: boolean;
  readonly closureScope: "ramp" | "carriageway" | null;
  readonly position: {
    readonly junctionFrom: string | null;
    readonly junctionTo: string | null;
    /** The junctions' numbers in the BASt register. */
    readonly junctionFromNumber?: string | null;
    readonly junctionToNumber?: string | null;
  } | null;
  readonly sourceFamily: string;
  /** The Land's two-digit code. */
  readonly state?: string | null;
  /** The nearest town, with its slug for the place page. */
  readonly town?: { readonly name: string; readonly slug: string | null } | null;
};

export type EntryInput = {
  readonly situation: Situation;
  /** The publishers' names of every source that carries it (the attribution titles). */
  readonly sources: readonly string[];
  /** The row's anchor. */
  readonly id?: string;
  /** The what line in a card's own words (a roadworks row's published title), instead of the kind. */
  readonly what?: string;
  /** Leave the publisher's wording out (a card that says it in its own detail line). */
  readonly wordingHidden?: boolean;
  /** Extra HTML after the lines (a card's detail, as the main app's motorway jam rows carry). */
  readonly tail?: string;
  /** A road page's link of a junction the row names to that junction's exit page (its name, its register number); null: plain. */
  readonly junctionHref?: (name: string, no: string | null | undefined) => string | null;
};

const name = (n: string): string => `<span translate="no">${esc(n)}</span>`;

/** A template with HTML slots: the template escaped, the slots put in as given. */
function fillHtml(template: string, slots: Readonly<Record<string, string>>): string {
  const keys = Object.keys(slots);
  let out: string = esc(fill(template, Object.fromEntries(keys.map((k, i) => [k, `\u0000${String(i)}\u0000`]))));
  keys.forEach((k, i) => {
    out = out.replace(`\u0000${String(i)}\u0000`, () => slots[k] ?? "");
  });
  return out;
}

/** Line 1: where. */
export function whereHtml(lang: Lang, s: Situation, junctionHref: EntryInput["junctionHref"] = undefined): string {
  const c = BLOCKS_COPY[lang].entries;
  const p = s.position;
  const a = p?.junctionFrom ?? null;
  const b = p?.junctionTo ?? null;
  // two equal numbers say nothing (the register numbers an exit and its interchange alike): the pair is named bare
  const bare = (p?.junctionFromNumber ?? null) !== null && p?.junctionFromNumber === p?.junctionToNumber;
  const plain = (n: string, no: string | null | undefined): string => (bare || no === null || no === undefined || no === "" ? name(n) : `${name(n)} (${name(no)})`);
  // on a road page, today's row links the junction to its exit page
  const named = (n: string, no: string | null | undefined): string => {
    const href = junctionHref?.(n, no) ?? null;
    return href === null ? plain(n, no) : `<a href="${esc(href)}">${plain(n, no)}</a>`;
  };
  const head =
    a !== null && b !== null && a !== b
      ? fillHtml(c.where.between, { a: named(a, p?.junctionFromNumber), b: named(b, p?.junctionToNumber) })
      : a !== null
        ? fillHtml(c.where.at, { a: named(a, p?.junctionFromNumber) })
        : b !== null
          ? fillHtml(c.where.at, { a: named(b, p?.junctionToNumber) })
          : "";
  const town = s.town === null || s.town === undefined ? "" : fillHtml(c.where.near, { town: s.town.slug === null ? name(s.town.name) : `<a href="/${lang}/${ROUTE_WORDS.place}/${esc(s.town.slug)}">${name(s.town.name)}</a>` });
  const land = s.state === null || s.state === undefined ? "" : esc((c.lands as Readonly<Record<string, string>>)[s.state] ?? "");
  return [head, town, land].filter((x) => x !== "").join(" · ");
}

/** Line 2: which direction; the destination is the publisher's place name, marked as a name. */
export function directionHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.dir;
  if (s.directionText !== null && s.directionText.trim() !== "") return fillHtml(c.toward, { to: name(s.directionText.trim()) });
  return esc(s.direction === "both" ? c.both : c.unknown);
}

/** "Mi., 29. Okt., 20:00" in Berlin, with the year when it is not `now`'s. */
export function weekdayWhen(lang: Lang, d: Date, now: Date): string {
  const year = (x: Date): string => dateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric" }).format(x);
  const y: Intl.DateTimeFormatOptions = year(d) === year(now) ? {} : { year: "numeric" };
  return dateTimeFormat(TAGS[lang], { timeZone: "Europe/Berlin", weekday: "short", day: "numeric", month: "short", ...y, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
}

/** "in 3 hours", "in 6 days", "2 days ago": minutes under an hour and a half, hours under a day and a half, else days. */
export function relativeHint(lang: Lang, d: Date, now: Date): string {
  const s = (d.getTime() - now.getTime()) / 1000;
  const f = relativeTimeFormat(TAGS[lang], { numeric: "auto" });
  if (Math.abs(s) < 90 * 60) return f.format(Math.round(s / 60), "minute");
  if (Math.abs(s) < 36 * 3600) return f.format(Math.round(s / 3600), "hour");
  return f.format(Math.round(s / 86400), "day");
}

/** Line 3: when — the window with weekdays, "in force now" or the relative start. */
export function whenText(lang: Lang, s: Situation, now: Date): string {
  const c = BLOCKS_COPY[lang].entries.when;
  const from = Date.parse(s.validity.from);
  const until = s.validity.until === null ? null : Date.parse(s.validity.until);
  if (!Number.isFinite(from)) return c.unknown;
  const a = weekdayWhen(lang, new Date(from), now);
  const span = until === null || !Number.isFinite(until) ? `${fill(c.from, { a })}, ${c.noEnd}` : fill(c.span, { a, b: weekdayWhen(lang, new Date(until), now) });
  const running = from <= now.getTime() && (until === null || until > now.getTime());
  const hint = running
    ? until === null
      ? c.running
      : `${c.running}, ${fill(c.ends, { rel: relativeHint(lang, new Date(until), now) })}`
    : from > now.getTime()
      ? fill(c.starts, { rel: relativeHint(lang, new Date(from), now) })
      : "";
  return [span, hint].filter((x) => x !== "").join(" · ");
}

/** Line 4: what it means — the published closure, lanes and delay; "not stated" when none is published. */
export function impactHtml(lang: Lang, s: Situation): string {
  const c = BLOCKS_COPY[lang].entries.impact;
  const xs: string[] = [];
  if (s.blocked) xs.push(s.closureScope === "ramp" ? c.ramp_closed : s.closureScope === "carriageway" ? c.carriageway_closed : c.full_closure);
  const n = s.lanes?.closed ?? null;
  const of = s.lanes?.total ?? null;
  if (!s.blocked && n !== null && n > 0) xs.push(of === null ? fill(c.lanes_closed_n, { n }) : fill(c.lanes_closed, { n, of }));
  if (s.kind === "jam") xs.push(c.jam);
  if (s.kind === "hazard") xs.push(c.danger);
  return xs.length === 0 ? `<span class="entry__unknown">${esc(c.unknown)}</span>` : `<strong>${esc(xs.join(" · "))}</strong>`;
}

/** A jam's published delay, its own line after the sources ("+25 min"), as the main app's jam rows say it. */
export function delayText(lang: Lang, s: Situation): string {
  return s.kind !== "jam" || s.delayMin === null || s.delayMin <= 0 ? "" : esc(fill(BLOCKS_COPY[lang].motorwayTop.delay, { m: s.delayMin }));
}

/** Line 5: what it is — the kind in the page's words; a kind the API added since (its enumeration is open) is "other". */
export const whatText = (lang: Lang, s: Situation): string => {
  const kinds: Readonly<Record<string, string | undefined>> = BLOCKS_COPY[lang].entries.kinds;
  return kinds[s.kind] ?? BLOCKS_COPY[lang].entries.kinds.other;
};

/** The publisher's wording, quoted once: its headline and text, German on a translated page. */
export function wordingHtml(lang: Lang, s: Situation): string {
  const words = [s.headline, s.description ?? ""].map((x) => x.trim()).filter((x) => x !== "");
  const text = [...new Set(words)].join(" — ");
  if (text === "") return "";
  const other = s.textLanguage !== lang ? ` lang="${esc(s.textLanguage)}"` : "";
  return `${esc(BLOCKS_COPY[lang].entries.wording)}: <q${other}>${esc(text)}</q>${translationNoteHtml(lang, s)}`;
}

/**
 * The note beside a publisher's German text on a page in another language (as the digest printed it): "Text only in
 * German", and "translation pending" while the API's translation is being made. Nothing on the German page or for a
 * translated text.
 */
export function translationNoteHtml(lang: Lang, s: Pick<Situation, "translation" | "textLanguage">): string {
  if (lang === "de" || s.textLanguage === lang || (s.translation !== "pending" && s.translation !== "none")) return "";
  const c = BLOCKS_COPY[lang].entries;
  return ` <small class="entry__lang">${esc(c.germanOnlyText)}${s.translation === "pending" ? ` · ${esc(c.translationPending)}` : ""}</small>`;
}

/** The map link of the situation's point, or nothing when it has none (or one outside Germany's box). */
export function mapHtml(lang: Lang, s: Situation): string {
  return s.location === null ? "" : mapLink(lang, s.location.lat, s.location.lon);
}

/** The whole entry, its lines in the rule's order (each line's class a literal: the class vocabulary reads literals). */
export function entryHtml(lang: Lang, input: EntryInput, now: Date): string {
  const s = input.situation;
  const c = BLOCKS_COPY[lang].entries;
  const line = (open: string, html: string): string => (html === "" ? "" : `${open}${html}</span>`);
  const sources = input.sources.length === 0 ? "" : esc(fill(c.sources, { list: input.sources.join(", ") }));
  const src = [sources, mapHtml(lang, s)].filter((x) => x !== "").join(" · ");
  return (
    `<div class="entry"${input.id === undefined ? "" : ` id="${esc(input.id)}"`}>` +
    line('<span class="entry__l entry__where">', whereHtml(lang, s, input.junctionHref)) +
    line('<span class="entry__l entry__dir">', directionHtml(lang, s)) +
    line('<span class="entry__l entry__when">', esc(whenText(lang, s, now))) +
    line('<span class="entry__l entry__impact">', impactHtml(lang, s)) +
    line('<span class="entry__l entry__what">', esc(input.what ?? whatText(lang, s))) +
    line('<span class="entry__l entry__src">', src) +
    line('<span class="entry__l">', delayText(lang, s)) +
    line('<span class="entry__l entry__wording">', input.wordingHidden === true ? "" : wordingHtml(lang, s)) +
    (input.tail ?? "") +
    `</div>`
  );
}

/** The footnote: situations no publisher placed, counted, never listed as if placed. */
export function footnoteHtml(lang: Lang, n: number): string {
  return n <= 0 ? "" : `<p class="pcard__note entry__footnote">${esc(fill(BLOCKS_COPY[lang].entries.footnote, { n }))}</p>`;
}

/** The publisher names of a family's credit lines: each attribution's title, before its ": " (the main app's `sourceTitle`). */
export function sourceNames(attribution: readonly { readonly family: string; readonly text: string }[], family: string): string[] {
  const titles = attribution.filter((a) => a.family === family).map((a) => {
    const i = a.text.indexOf(": ");
    return i > 0 ? a.text.slice(0, i) : a.text;
  });
  return [...new Set(titles)];
}
