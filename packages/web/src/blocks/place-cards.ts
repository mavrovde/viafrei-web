/**
 * What a place's page says around its cards: the traffic light with its map, the first block, the low-emission zone and
 * the block of what is quiet. The cards themselves stand in `features/place/`, one module each; `set.ts` prints them all.
 */
import { entriesIn } from "../lib/same-rows.js";
import { isWarningsFamily } from "../site/summary-credit.js";
import { standOf } from "../shared/answer-meta.js";
import { esc, foldWhole, jumpLinks, PAGE_HEAD_COPY, raw, statusLine, topItems, type JumpLink, type StatusLamp, type TopItem } from "@viafrei/design";
import { askedHtml, unreadLine } from "./asked.js";
import { capital } from "./context-block.js";
import { whenOfRow } from "./motorway-first.js";
import { sectionNameHtml } from "./junction-name.js";
import type { Lang } from "../site/pages.js";
import { atOf, instant, berlinWhen, contextOf, oldWarningsOf, oldWarningsReason, staleHtml, oldLampsOf, type BlockRead, readAt } from "./common.js";
import { creditLines, withoutUnowned } from "../shared/credit-lines.js";
import { inViewOf } from "../shared/licence-class.js";
import { cautionsOf } from "../shared/note-kinds.js";
import { madeOf } from "../lib/sources-line.js";
import { BLOCKS_COPY, closedOnce, fill, plural } from "./copy.js";
import { gapIn, isQuiet, saidOr } from "./quiet.js";
import { whatText } from "../features/situation/headline.js";
import { greenText, isListedOnly, lampedNow } from "../features/situation/lamp.js";
import { byTime, holdsNow } from "../features/situation/phase.js";
import type { Situation } from "../features/situation/situation.js";
import { familiesOfSituation } from "../features/situation/sources.js";
import { calendarDay, TAGS, berlinDayOf } from "../lib/dates.js";
import { numberFormat } from "../lib/intl-formats.js";
import { apiLangOf } from "../api/client.js";
import { placeMapHtml, type PlaceMapMark } from "./place-map.js";
import { note } from "../features/place/card.js";
import { roadAnchorsOf, roadRowsOf } from "../features/place/road-rows.js";
import { warningsCount, warningsOf } from "../features/place/warnings.js";
import { arr, isObj, num, str, textOnLine } from "../shared/json.js";
import { nameHtml } from "../shared/html.js";
import { PLACE_LIMITS, PLACE_RINGS_M } from "../features/place/rules.js";
import type { Point } from "../features/place/cells.js";
import { footOf, isLamp, type Lamp, LAMP_WORD, ring } from "../features/place/parts.js";
import { LAMP_CARD } from "../features/motorway/ampel.js";
import { zoneRulesOf } from "./zone-rules.js";

/** A place overview's named point, "lat,lon" to five places (the place page's cards' `at`); null without a name or a location. */
export function namedPointOf(data: unknown): { readonly name: string; readonly at: string } | null {
  const place = isObj(data) ? data["place"] : null;
  const loc = isObj(place) ? place["location"] : null;
  const name = isObj(place) && typeof place["name"] === "string" ? place["name"].trim() : "";
  if (!isObj(loc) || typeof loc["lat"] !== "number" || typeof loc["lon"] !== "number" || name === "") return null;
  return { name, at: `${loc["lat"].toFixed(5)},${loc["lon"].toFixed(5)}` };
}

const LAMP_RANK: Readonly<Record<Lamp, number>> = { green: 0, amber: 1, red: 2 };

const worse = (a: Lamp, b: Lamp): Lamp => (LAMP_RANK[b] > LAMP_RANK[a] ? b : a);

// ---------------------------------------------------------------- the Ampel

type LampReason = { readonly reason: string; readonly lamp: Lamp; readonly count: number };
/** The Ampel's reason codes in the motorway pages' words; a code with none reads as a warning, never dropped. */
const WHY: Readonly<Record<string, "closure" | "ramp" | "jam" | "roadworks" | "warning">> = { road_closed: "closure", ramp_closed: "ramp", jam: "jam", narrowing: "roadworks", warning: "warning", safety: "warning", weather_warning: "warning" };

/**
 * A reason of the Ampel: its list item, and its words without markup (the first block's sentence, escaped where written);
 * `credits`: the credit lines its words rest on, when they state another card's data than the roads'.
 */
type AmpelReason = { readonly html: string; readonly text: string; readonly credits?: readonly string[] };
/** `source`: the credit lines a part owes beside its reasons. */
type AmpelPart = { readonly lamp: Lamp; readonly reasons: readonly AmpelReason[]; readonly source?: string };
/**
 * The roads' part of the Ampel: their lamp with a reason per code, or a yellow reason of its own when the read failed.
 * A reason names the card it links (`ampel__reason--in-<card>`), so the topic filter's note says when its card is
 * hidden (#1085 AC 1, by the stylesheet alone).
 */
function roadsAmpel(lang: Lang, roads: BlockRead | null, now: Date): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const unread: AmpelPart = { lamp: "amber", reasons: [{ html: `<li class="ampel__reason ampel__reason--yellow">${esc(c.ampel.sightRoads)}</li>`, text: c.ampel.sightRoads }] };
  if (roads === null) return unread;
  const data = lampedNow(roads.data, now, readAt(roads));
  if (!isObj(data) || !isLamp(data["lamp"])) return unread;
  const roadLamp = data["lamp"];
  const rs = arr(data["lampReasons"]).filter((x): x is LampReason => isObj(x) && typeof x["reason"] === "string" && isLamp(x["lamp"]) && typeof x["count"] === "number" && x["count"] > 0);
  // old reports are a reason of their own with their Stand, and never green
  const old = oldLampsOf(roads) ? fill(mw.sight.autobahnStale, { t: berlinWhen(lang, new Date(standOf(roads.meta, "autobahn")?.at ?? roads.meta.generatedAt), now) }) : null;
  const oldReason: readonly AmpelReason[] = old === null ? [] : [{ html: `<li class="ampel__reason ampel__reason--yellow ampel__reason--in-roads"><a href="#pcard-roads">${esc(old)}</a></li>`, text: old }];
  return {
    lamp: old === null ? roadLamp : worse("amber", roadLamp),
    reasons: rs.filter((x) => old === null || x.reason !== "limited_sight").map((x): AmpelReason => {
      // a source out of sight is no warning, and its count is of sources, not of reports
      if (x.reason === "limited_sight") return { html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]} ampel__reason--in-roads"><a href="#pcard-roads"><strong>${esc(mw.sight.word)}</strong></a></li>`, text: mw.sight.word };
      const why = mw.why[WHY[x.reason] ?? "warning"];
      const n = fill(mw.grouped, { n: x.count });
      return { html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[x.lamp]} ampel__reason--in-roads"><a href="#pcard-roads"><strong>${esc(why)}</strong> · ${esc(n)}</a></li>`, text: `${why} · ${n}` };
    }).concat(oldReason),
  };
}
/**
 * The DWD's part of the Ampel: its lamp with the warnings' count, nothing when green, a yellow reason when the read
 * failed. Old warnings are a reason of their own with their Stand and keep the lamp from green; an amber lamp with no
 * warning listed names the weather source that is old, never "warning, 0".
 */
function weatherAmpel(lang: Lang, weather: BlockRead | null, now: Date): AmpelPart {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw;
  const yellow = (text: string, linked: boolean): AmpelReason => ({ html: `<li class="ampel__reason ampel__reason--yellow${linked ? " ampel__reason--in-warnings" : ""}">${linked ? `<a href="#pcard-warnings">${esc(text)}</a>` : esc(text)}</li>`, text });
  if (weather === null || !isObj(weather.data) || !isLamp(weather.data["lamp"])) return { lamp: "amber", reasons: [yellow(`${c.title.warnings}: ${c.error}`, false)] };
  const wxLamp = weather.data["lamp"];
  const old = oldWarningsOf(weather);
  const n = arr(weather.data["warnings"]).length;
  const reasons: AmpelReason[] = [];
  // the count is our summary of the DWD's warnings: its line stands with the reason, as on the motorway's Ampel;
  // a note of the answer that no source carries stands once, on the warnings card this reason links to
  const warned = creditLines({ ...contextOf(lang, weather), meta: withoutUnowned(weather.meta) }, weather.meta.attribution.filter((a) => isWarningsFamily(a.family)));
  if (n > 0 && wxLamp !== "green") {
    const count = warningsCount(lang, n);
    reasons.push({ html: `<li class="ampel__reason ampel__reason--${LAMP_WORD[wxLamp]} ampel__reason--in-warnings"><a href="#pcard-warnings"><strong>${esc(mw.ampel.why.warning)}</strong> · ${esc(count)}</a></li>`, text: `${mw.ampel.why.warning} · ${count}`, credits: warned });
  }
  if (old !== null) reasons.push(yellow(oldWarningsReason(lang, old.at, now), true));
  if (reasons.length === 0 && wxLamp !== "green") {
    // the warnings are current and none is listed: another weather source keeps the lamp from green (the road forecast)
    const f = weather.meta.freshness?.find((x) => x.stale === true);
    const at = instant(f?.dataAsOf);
    const stand = at === null ? "" : ` · ${fill(mw.page.stand, { t: berlinWhen(lang, at, now) })}`;
    const source = f?.family.startsWith("dwd_road") === true ? mw.cards.kind.roadweather : mw.cards.kind.weather;
    reasons.push(yellow(f === undefined ? `${source}: ${mw.ampel.sight.word}` : `${source}: ${mw.panels.state.stale}${stand}`, false));
  }
  const source = n > 0 && wxLamp !== "green" ? warned.join("") : "";
  return { lamp: old !== null ? worse("amber", wxLamp) : wxLamp, reasons, source };
}
/** The place Ampel's first reason (the order its list shows them); none when it has none. */
export const firstReason = (lang: Lang, roads: BlockRead | null, weather: BlockRead | null, now: Date): AmpelReason | undefined =>
  [...roadsAmpel(lang, roads, now).reasons, ...weatherAmpel(lang, weather, now).reasons][0];

/**
 * The inline traffic light (the digest's `ampelSvg`): three lamps in a vertical housing, the lit one filled, each with
 * its word; `p` keeps the ids unique, `line` is the id of the sentence that says why.
 */
function ampelSvg(lang: Lang, lamp: Lamp, p: string, line: string): string {
  const c = BLOCKS_COPY[lang].mw.ampel;
  const on = LAMP_WORD[lamp];
  const lamps = (["red", "yellow", "green"] as const)
    .map((l, i) => {
      const cy = 24 + i * 40;
      const is = l === on ? " is-on" : "";
      return `<circle class="ampel__lamp ampel__lamp--${l}${is}" cx="26" cy="${String(cy)}" r="15"/><text class="ampel__label${is}" x="52" y="${String(cy + 5)}">${esc(c.lamp[l])}</text>`;
    })
    .join("");
  return `<svg class="ampel__svg" viewBox="0 0 150 128" role="img" aria-labelledby="${p}-t" aria-describedby="${line}" focusable="false"><title id="${p}-t">${esc(fill(c.svgTitle, { lamp: c.lamp[on] }))}</title><rect class="ampel__housing" x="4" y="2" width="44" height="124" rx="10"/>${lamps}</svg>`;
}

/**
 * The place's Ampel (the main app's `placeAmpel`, one rule): the worse of the roads' lamp and the DWD's lamp at the
 * point; a read that failed is a yellow reason of its own, so green needs both answers.
 */
export function placeAmpelHtml(lang: Lang, label: string, roads: BlockRead | null, weather: BlockRead | null, now: Date, point: { readonly lat: number; readonly lon: number } | null = null, marks: readonly PlaceMapMark[] = []): string {
  const c = BLOCKS_COPY[lang].place;
  const mw = BLOCKS_COPY[lang].mw.ampel;
  const r = roadsAmpel(lang, roads, now);
  const x = weatherAmpel(lang, weather, now);
  const reasons = [...r.reasons, ...x.reasons];
  const lamp = worse(worse("green", r.lamp), x.lamp);
  const w = LAMP_WORD[lamp];
  // said only where neither has a reason, so both were read
  const at = new Date(Math.min(...[roads, weather].flatMap((x) => (x === null ? [] : [atOf(x).getTime()]))));
  const line =
    reasons.length === 0
      ? `<strong class="ampel__word">${esc(mw.lamp[w])}</strong> — ${esc(saidOr(lang, { gap: gapIn(roads, weather) }, fill(greenText(lang, isObj(roads?.data) ? roads.data["situations"] : null, now), { t: berlinWhen(lang, at, now) })))}`
      : `<strong class="ampel__word">${esc(mw.lamp[w])}</strong>`;
  const head = esc(fill(c.ampel.head, { place: "\u0000" })).replace("\u0000", () => nameHtml(label));
  const scope = esc(fill(c.ampel.scope, { km: ring(lang, PLACE_RINGS_M.roads), place: "\u0000" })).replace("\u0000", () => nameHtml(label));
  const why = reasons.length === 0 ? "" : `<ol class="ampel__why" id="pampel-why" aria-label="${esc(mw.reasonsLabel)}">${reasons.map((x) => x.html).join("")}</ol>`;
  return `<div role="region" class="pcard pcard--${LAMP_CARD[lamp]} ampel ampel--${w} place-ampel" id="place-ampel" aria-labelledby="pampel-h"><header class="pcard__head"><h3 class="pcard__title ampel__title" id="pampel-h">${head}</h3></header><div class="ampel__body">${ampelSvg(lang, lamp, "pampel", "pampel-line")}<div class="ampel__text"><p class="ampel__line" id="pampel-line">${line}</p><p class="motorway__note ampel__scope">${scope}</p>${why}${x.source ?? ""}</div></div>${placeMapFold(lang, placeMapHtml(lang, point, PLACE_RINGS_M.roads, marks, roads === null ? null : new Date(standOf(roads.meta)?.at ?? roads.meta.generatedAt), now))}</div>`;
}

/**
 * The digest-era place Ampel's map fold (`renderPlaceAmpel`, #1176/#1177; v0.11.7's API renderer drew no place map, so
 * this is kept as an extra that asks no read and only lowers the page): the map folded WHOLE behind its own "Karte anzeigen" line
 * (its credits inside with it). From 601 px the stylesheet opens it, but the
 * desktop home and a station's desktop keep it closed (`site.css`, `ampel__mapfold`): the lamp, its reasons and its line
 * are the first screen. "" stays "".
 */
function placeMapFold(lang: Lang, map: string): string {
  return map === "" ? "" : foldWhole(map, esc(fill(PAGE_HEAD_COPY[lang].showCounted, { x: PAGE_HEAD_COPY[lang].map })), "ampel__mapfold");
}

// ---------------------------------------------------------------- the first block

/** The first block's frame, which the layout lifts under the H1 (`liftPlaceFirst`); not imported from `lib/commute`, whose motorway page imports these cards. */
const PAGE_FIRST_OPEN = '<div class="pagefirst" id="page-first">';
const PAGE_FIRST_CLOSE = "</div><!--/page-first-->";
const FIRST_CARD = { closure: "closures", jam: "jams", accident: "jams", roadworks: "roadworks" } as const;
const FIRST_SEVERITY = { closures: "closure", jams: "jam", warnings: "disruption", roadworks: "roadworks" } as const;
const FIRST_LAMP: Readonly<Record<string, StatusLamp>> = { red: "red", yellow: "amber", green: "green" };

/**
 * How many rows a card lists (the `<li>` of its list, those behind its "alle N anzeigen" too, as 0.11.7's `countOf`
 * counted the card's items), null when it lists none: a jump chip's number (FS4).
 */
export function rowsCountOf(html: string): number | null {
  // the list's rows past its first ones stand behind its "alle N anzeigen" fold (`list`): they count too
  const m = /<ul class="pcard__list">([\s\S]*?)<\/ul>(?:<details class="pcard__more pcard__rest"><summary class="pcard__moresum"[^>]*>(?:(?!<\/summary>)[\s\S])*<\/summary><div class="pcard__morebody"><ul [^>]*class="pcard__list"[^>]*>([\s\S]*?)<\/ul>)?/u.exec(html);
  return m === null ? null : entriesIn(`${m[1] ?? ""}${m[2] ?? ""}`);
}

/** A card the first block links to; `count` null: its chip has no number. */
export type CardJump = { readonly id: string; readonly title: string; readonly count: number | null };

/** The longest place of a city's report the first block names (its card holds it whole). */
const PLACED_MAX = 80;
/** What a report without a road is about: the street its publisher names, German on every page and marked so, else its kind in words. */
function placedWhat(lang: Lang, s: Situation): string {
  const place = textOnLine(s.place);
  return place === "" || place.length > PLACED_MAX ? esc(whatText(lang, s)) : `<span lang="de" translate="no">${esc(place)}</span>`;
}

/**
 * #1176 (prod 0.11.7's `placeFirstHtml`): a place page's first block (a point's cards — a station's, an exit's — have their
 * page's own), lifted under the H1 — the Ampel's lamp with the road
 * rows counted (or the Ampel's reason when no row is), the first rows, the jump chips to the cards shown and the credits.
 * Built from the reads the cards already hold; a block resting on a source whose licence keeps it in view stands in a
 * `data-nosnippet` box (FS11d), so the head reads no "now" from it.
 * `credits`: the credit lines `reason` rests on, given when it is the sentence.
 * `lead`: the place's lead (`features/place/lead.ts`), before the chips.
 */
export function placeFirstHtml(lang: Lang, ampel: string, reason: string | undefined, roads: BlockRead | null, cards: readonly CardJump[], now: Date, at: Point | null = null, credits: readonly string[] = [], lead = ""): string {
  const h = PAGE_HEAD_COPY[lang];
  const w = BLOCKS_COPY[lang].counts;
  const read = roads !== null && isObj(roads.data) && Array.isArray(roads.data["situations"]);
  const rows = read ? (roads.data as { situations: unknown[] }).situations.filter(isObj).slice(0, PLACE_LIMITS.roads) as unknown as readonly Situation[] : [];
  const lamp: StatusLamp = read ? (FIRST_LAMP[/\bampel--(red|yellow|green)\b/u.exec(ampel)?.[1] ?? ""] ?? "unknown") : "unknown";
  const cardOf = (s: Situation): keyof typeof FIRST_SEVERITY => (FIRST_CARD as Readonly<Record<string, keyof typeof FIRST_SEVERITY>>)[s.kind] ?? "warnings";
  // a message still to come, or a closure that is over, is listed, not counted; a green lamp over it says that nothing in force is reported
  const n = (k: keyof typeof FIRST_SEVERITY): number => rows.filter((s) => cardOf(s) === k && holdsNow(s, now)).length;
  const idle = roads !== null && rows.some((s) => isListedOnly(s, now)) ? fill(greenText(lang, rows, now), { t: berlinWhen(lang, atOf(roads), now) }) : null;
  const counted = [plural(lang, w.closures, n("closures")), plural(lang, w.jams, n("jams")), plural(lang, w.warnings, n("warnings")), plural(lang, w.roadworks, n("roadworks"))].filter((_, i) => [n("closures"), n("jams"), n("warnings"), n("roadworks")][i]! > 0);
  // no road row and not green: the Ampel's first reason is the sentence ("nothing reported" would contradict the lamp)
  const byReason = read && counted.length === 0 && lamp !== "green" && reason !== undefined;
  const sentence = !read ? esc(h.error) : esc(saidOr(lang, { counts: counted.join(", "), reason: byReason ? reason : null, gap: gapIn(roads), idle }, h.nothing));
  const stand = read ? raw(esc(fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, atOf(roads), now) }))) : null;
  // each item links to its row where a card lists it (the roads card's listed rows, the motorways card's Autobahn rows,
  // which are all listed), else to the roads card: an anchor no listed row carries is never linked
  const anchors = roadAnchorsOf(rows);
  const split = roadRowsOf(roads, now, at);
  const shown = new Set([...(split?.listed ?? []), ...(split?.motorways ?? [])].map((x) => x.anchor));
  // what holds now; what is still to come only where nothing does
  const [come, ahead] = byTime(rows.map((s, i) => ({ s, anchor: anchors[i]! })), (x) => x.s, now);
  const items: TopItem[] = (come.length > 0 ? come : ahead).map(({ s, anchor }) => {
    const id = shown.has(anchor) ? anchor : "pcard-roads";
    const card = cardOf(s);
    const section = [s.position?.junctionFrom, s.position?.junctionTo].filter((v): v is string => v !== null && v !== undefined && v.trim() !== "").join(" - ");
    const where = [s.road ? `<span translate="no">${esc(s.road)}</span>` : "", section === "" ? "" : sectionNameHtml(lang, section)].filter((x) => x !== "").join(" ");
    return { severity: FIRST_SEVERITY[card], what: raw(esc(h.what[FIRST_SEVERITY[card]])), where: raw(`<a class="mw-in" href="#${esc(id)}">${where === "" ? placedWhat(lang, s) : where}</a>`), when: whenOfRow(lang, card, s, now) };
  });
  // a green lamp is made of every source the answer names, none of them shown by itself; a row on its own
  const shownBy = roads === null ? [] : roads.meta.attribution.filter((a) => (rows.length === 0 && lamp === "green") || rows.some((s) => familiesOfSituation(s).includes(a.family)));
  const lines = roads === null ? "" : creditLines(contextOf(lang, roads), shownBy).join("");
  const warned = byReason ? credits : [];
  const inView = warned.length > 0 || shownBy.some((a) => inViewOf(a.licence, a.text).form !== "inside");
  const links: JumpLink[] = cards.map((x) => ({ target: `pcard-${x.id}`, label: raw(esc(x.title)), count: x.count }));
  const now0 = String(statusLine({ lamp, lampWord: raw(esc(h.lamp[lamp])), sentence: raw(sentence), stand, id: "place-status" })) + String(topItems(items, raw(esc(h.top))));
  return PAGE_FIRST_OPEN + (inView ? `<div class="pagefirst__now" data-nosnippet>${now0}</div>` : now0) + lead + String(jumpLinks(links, raw(esc(h.jumps)))) + (rows.length === 0 ? madeOf(lines) : lines) + warned.join("") + PAGE_FIRST_CLOSE;
}

// ---------------------------------------------------------------- the cards

// ---------------------------------------------------------------- the low-emission zone

/** A register key standing in for a zone's name ("DE_NW_23"): never shown as a name. */
const REGISTER_KEY = /^[A-Z]{2}_[A-Z]{2}_\d+$/u;
/** The verdicts that answer for the point; "unknown" says nothing here, since no boundary held is not that there is no zone. */
const ZONE_VERDICTS: ReadonlySet<unknown> = new Set(["inside", "transfer", "outside"]);
/** The national register's family: its rows are named by their city, never by their key. */
const NATIONAL_ZONES = "uba_umweltzonen";

/**
 * A zone row's name: the API's own (`label`, never a register key), else as the site makes it of the row: the publisher's
 * name where it names one, the word "Umweltzone" with its city where the name is a register key or lacks the city.
 */
function zoneNameOf(row: Readonly<Record<string, unknown>>): string {
  const label = str(row["label"]);
  if (label !== null) return label;
  const name = str(row["name"]) ?? "";
  const city = str(row["city"]);
  if (row["sourceFamily"] === NATIONAL_ZONES || REGISTER_KEY.test(name)) return city === null ? `Umweltzone (${str(row["publisher"]) ?? ""})` : `Umweltzone ${city}`;
  if (city !== null && !name.toLowerCase().includes(city.toLowerCase())) return `Umweltzone ${city}`;
  return /umweltzone/iu.test(name) ? name : `Umweltzone ${name}`;
}

/**
 * The curated entry: its name, plaque and whether it states its zone; and, since viafrei-api 2.7.1, its own texts in the
 * answer's language (`zone`: what it covers or when it was lifted; `excludedText`: why its data is not passed on;
 * `unconfirmed` / `unconfirmedNote`: its open doubt, bare and as the platform tells it; `source`: its source's name),
 * null where the answer carries none (an entry named only by the verdict's plaque).
 */
type ZoneEntry = { readonly name: string; readonly plakette: string | null; readonly covered: boolean; readonly zone: string | null; readonly excludedText: string | null; readonly unconfirmed: string | null; readonly unconfirmedNote: string | null; readonly source: string | null; readonly reviewedOn: string | null };

const NO_TEXTS = { zone: null, excludedText: null, unconfirmed: null, unconfirmedNote: null, source: null, reviewedOn: null } as const;

/** The curated list's entry that speaks for the point: its Gemeinde's (`zoneCity`, one the list holds), else the one the verdict's plaque names. */
function zoneEntryOf(data: Readonly<Record<string, unknown>>, plaque: Readonly<Record<string, unknown>> | null): ZoneEntry | null {
  const c = isObj(data["zoneCity"]) ? data["zoneCity"] : null;
  const name = c === null ? null : str(c["name"]);
  if (c !== null && name !== null && (c["covered"] === true || c["excluded"] === true))
    return { name, plakette: str(c["plakette"]), covered: c["excluded"] !== true, zone: str(c["zone"]), excludedText: str(c["excludedText"]), unconfirmed: str(c["unconfirmed"]), unconfirmedNote: str(c["unconfirmedNote"]), source: str(c["source"]), reviewedOn: str(c["reviewedOn"]) };
  if (plaque?.["from"] !== "curated_entry") return null;
  const entry = str(plaque["entry"]);
  return entry === null ? null : { name: entry, plakette: str(plaque["plakette"]), covered: plaque["covered"] === true, ...NO_TEXTS };
}

/**
 * The zone in full: "<name>: <what the zone covers> <the plaque on its signs, or why its data is not given> (<source>;
 * <what is not confirmed>)"; null when the answer carries no description or no source (the plain sentences then speak). The
 * API writes in German and English. On another language's page a green zone's description stands in English, marked as
 * that, and the rest is the page's own; a zone that is lifted or not given is said by the plain sentences alone.
 */
function wholeZoneSentence(lang: Lang, e: ZoneEntry): string | null {
  const apiLang = apiLangOf(lang);
  const own = lang === apiLang;
  const green = e.plakette === "green" && e.excludedText === null;
  if (e.zone === null || e.source === null || (!own && !green)) return null;
  const z = BLOCKS_COPY[lang].place.zone;
  const zone = own ? esc(e.zone) : `<span lang="${apiLang}">${esc(e.zone)}</span>`;
  const more = green ? z.sign : e.excludedText;
  const doubt = own || e.unconfirmedNote === null ? e.unconfirmedNote : z.doubt.replace(/\.$/u, "");
  const open = doubt === null ? "" : `; ${esc(doubt)}`;
  return `${nameHtml(e.name)}: ${zone}${more === null ? "" : ` ${esc(more)}`} (${nameHtml(e.source)}${open})`;
}

/** `copy` filled with the entry's name (as a name) and `d`, escaped. */
const withName = (copy: string, name: string, d = ""): string => esc(fill(copy, { name: "\u0000", d })).replace("\u0000", () => nameHtml(name));

/**
 * The entry's sentence: the zone in full (`wholeZoneSentence`), else in short: a lifted zone says so and when, a zone
 * whose data may not be passed on says that, a green zone which plaque its signs show, each with its open doubt and its source.
 * An entry without a plaque says nothing: the answer does not carry an entry's lifted day, so it cannot tell a lifted
 * zone from none, and a lifted one must never read "has no zone".
 */
function zoneEntryHtml(lang: Lang, e: ZoneEntry, liftedOn: string | null): string {
  const whole = wholeZoneSentence(lang, e);
  if (whole !== null) return whole;
  const z = BLOCKS_COPY[lang].place.zone;
  const source = e.source;
  const tail = (e.unconfirmed === null ? "" : ` ${esc(z.doubt)}`) + (source === null ? "" : ` ${esc(fill(z.source, { s: "\u0000" })).replace("\u0000", () => nameHtml(source))}`);
  if (liftedOn !== null) return withName(z.lifted, e.name, calendarDay(liftedOn, lang)) + tail;
  if (!e.covered) return withName(z.excluded, e.name) + tail;
  return e.plakette === "green" ? `${withName(z.named, e.name)} ${esc(z.sign)}${tail}` : "";
}

/** A boundary's distance: metres to 10, from a kilometre on kilometres to one decimal, in the page's notation. */
export function zoneDistance(lang: Lang, m: number): string {
  if (m < 995) return `${String(Math.max(10, Math.round(m / 10) * 10))} m`;
  return `${numberFormat(TAGS[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(m / 1000)} km`;
}

/**
 * What the published boundary says of the point: in a zone, outside it with the way to it, or in a released area. The
 * name is the zone's own row's, else the one the verdict gives; null without a name or a way, never said with a gap.
 */
function zoneVerdictText(lang: Lang, v: Readonly<Record<string, unknown>>, zones: readonly Readonly<Record<string, unknown>>[], where: string): string | null {
  const z = BLOCKS_COPY[lang].place.zone;
  const rowOf = (key: unknown): Readonly<Record<string, unknown>> | undefined => zones.find((x) => x["key"] === key);
  if (v["kind"] === "transfer") {
    const row = rowOf(v["transfer"]);
    const area = str(row?.["label"]) ?? str(row?.["name"]) ?? str(v["releasedAreaName"]);
    return area === null ? null : fill(z.zoneReleased, { where, zone: area });
  }
  const row = rowOf(v["zone"]);
  const zone = row === undefined ? str(v["zoneName"]) : zoneNameOf(row);
  if (zone === null) return null;
  if (v["kind"] === "inside") return fill(z.zoneIn, { where, zone });
  const m = num(v["distanceM"]);
  return m === null ? null : fill(z.zoneOut, { where, zone, d: zoneDistance(lang, m) });
}

/** The published boundary's verdict at the point, or the place's centre on a place's page (today's `boundaryHtml`), its plaque where no entry follows, and its data's date; "" when the answer names no zone. */
function zoneBoundaryHtml(lang: Lang, v: Readonly<Record<string, unknown>>, zones: readonly Readonly<Record<string, unknown>>[], where: string, plaqueHere: boolean): string {
  const z = BLOCKS_COPY[lang].place.zone;
  const verdict = zoneVerdictText(lang, v, zones, where);
  if (verdict === null) return "";
  const plaque = plaqueHere && isObj(v["plaque"]) && v["plaque"]["from"] === "national_fact" ? ` ${z.zoneGreenFact}` : "";
  const dataDate = str(v["dataDate"]);
  const readAt = instant(v["boundaryReadAt"]);
  let date = "";
  if (dataDate !== null) date = ` ${fill(z.zoneDate, { d: calendarDay(dataDate, lang) })}`;
  else if (readAt !== null) date = ` ${closedOnce(fill(z.zoneRead, { d: calendarDay(berlinDayOf(readAt), lang) }))}`;
  return esc(verdict + plaque + date);
}

/** The zone block's sentences from the answer: the boundary's (empty when none answers), the entry's (empty when none speaks) and those on entering, where one of the two speaks of a zone in force; `reviewedOn`: the older of the days the entry and those were last read, null when neither says one. */
type ZoneSentences = { readonly boundary: string; readonly sentence: string; readonly entry: ZoneEntry | null; readonly rules: readonly string[]; readonly reviewedOn: string | null };

/**
 * Which sentences the answer gives (today's `rulesHintFor`): the boundary's when its verdict answers for the point and
 * its zone is not lifted, said of the place's centre on a place's page and of the point elsewhere; the entry's when
 * the curated list holds one.
 */
function zoneSentencesOf(lang: Lang, data: Readonly<Record<string, unknown>>, at: { readonly town: string | null; readonly centre: boolean }): ZoneSentences {
  const z = BLOCKS_COPY[lang].place.zone;
  const v = isObj(data["zoneVerdict"]) ? data["zoneVerdict"] : null;
  const liftedOn = v === null ? null : str(v["liftedOn"]);
  const plaque = v !== null && isObj(v["plaque"]) ? v["plaque"] : null;
  const entry = zoneEntryOf(data, plaque);
  const where = at.centre && at.town !== null ? fill(z.whereCentre, { place: at.town }) : z.wherePoint;
  const answers = v !== null && ZONE_VERDICTS.has(v["kind"]) && liftedOn === null;
  const boundary = answers ? zoneBoundaryHtml(lang, v, arr(data["zones"]).filter(isObj), where, entry === null) : "";
  const sentence = entry === null ? "" : zoneEntryHtml(lang, entry, liftedOn);
  // a zone in force is spoken of: the one around the point, for which no entry speaks (the block stands only with its boundary's sentence), or the entry's own
  const inForce = entry === null ? plaque?.["from"] === "national_fact" : liftedOn === null && (entry.plakette === "green" || !entry.covered);
  const entering = inForce ? zoneRulesOf(lang, data) : { rules: [], reviewedOn: null };
  // the older first; no day sorts after every day
  const [reviewedOn] = [sentence === "" ? null : entry?.reviewedOn, entering.reviewedOn].sort();
  return { boundary, sentence, entry, rules: entering.rules, reviewedOn: reviewedOn ?? null };
}

/** The zone block's question to an assistant, naming the place (or the entry's town). */
function zoneAskHtml(lang: Lang, asked: string | null): string {
  if (asked === null) return "";
  const q = esc(fill(BLOCKS_COPY[lang].place.zone.ask, { place: "\u0000" })).replace("\u0000", () => nameHtml(asked));
  return `<p class="pcard__ask"><span class="pcard__asklabel">${esc(BLOCKS_COPY[lang].place.ask.label)}:</span> <q class="pcard__q">${q}</q></p>`;
}

/** Our own warning that no zone we know is no "all clear", in the words the data steward allows, where the answer carries it and the block says something of a zone: said here (`data-said`), not on the line of sources, which holds the note whole. Where the page says nothing of a zone there is nothing to warn of. */
function zoneUnknownHtml(lang: Lang, r: BlockRead): string {
  if (!r.meta.notes.condition.some((n) => cautionsOf(n)?.includes("zone_unknown"))) return "";
  const words = BLOCKS_COPY[lang].sources.caution.zone_unknown;
  return `<p class="pcard__note" data-said="zone_unknown">${esc(capital(lang, words))}.</p>`;
}

/** A sentence as a note paragraph; nothing for an empty one. */
const noteOf = (html: string): string => (html === "" ? "" : `<p class="pcard__note">${html}</p>`);

/**
 * Today's low-emission-zone block after the cards of a point (today's site's `rulesHtml`): shown when the published
 * boundary answers for the point (inside, in a released area, outside within reach; a lifted zone's boundary is not
 * shown) or the curated list's entry for the point's Gemeinde says something. Its boundary sentence, its entry's
 * sentence, who may enter (`zoneRulesOf`), the day what it says was last read, the question to an assistant and the answer's credits. A read that failed shows nothing,
 * as today's. Without the point's Gemeinde (its read was late or failed) its own entry was not asked, and a town whose
 * zone data may not be passed on speaks through that entry alone: "outside the zone of <neighbour>" would then read as
 * all clear, so only a point inside a published boundary is told.
 */
export const zoneHtml = (lang: Lang, r: BlockRead | null, town: string | null, centre: boolean): string =>
  askedHtml(r, zoneAside(lang, unreadLine(lang)), (a) => zoneOf(lang, a, town, centre));
const zoneAside = (lang: Lang, body: string): string => `<aside class="place__rules" aria-labelledby="place-rules-t"><h3 class="place__rulestitle" id="place-rules-t">${esc(BLOCKS_COPY[lang].place.zone.head)}</h3>${body}</aside>`;

function zoneOf(lang: Lang, r: BlockRead, town: string | null, centre: boolean): string {
  if (!isObj(r.data)) return "";
  if (town === null && !(isObj(r.data["zoneVerdict"]) && r.data["zoneVerdict"]["kind"] === "inside")) return "";
  const { boundary, sentence, entry, rules, reviewedOn } = zoneSentencesOf(lang, r.data, { town, centre });
  if (boundary === "" && sentence === "") return "";
  const z = BLOCKS_COPY[lang].place.zone;
  const reviewedHtml = reviewedOn === null ? "" : note(fill(z.reviewed, { d: calendarDay(reviewedOn, lang) }));
  return zoneAside(
    lang,
    noteOf(boundary) +
    noteOf(sentence) +
    rules.map(noteOf).join("") +
    zoneUnknownHtml(lang, r) +
    reviewedHtml +
    zoneAskHtml(lang, town ?? entry?.name ?? null) +
    `<footer class="place__rulessrc">${footOf(lang, r, [r.data])}</footer>`,
  );
}

/**
 * The main app's quiet block at the end of the set: what is quiet around the place (today: no DWD warning in force),
 * with the warnings' credits; written only when the weather answer holds no warning.
 */
export function quietHtml(lang: Lang, r: BlockRead | null, now: Date, roads: BlockRead | null): string {
  // a card is shown or quiet, never both: with the road forecast the warnings card stands and says the all-clear itself;
  // with old warnings nothing is clear, and that card says so
  if (r === null || warningsOf(lang, r, now) !== "quiet") return "";
  const c = BLOCKS_COPY[lang].place;
  // "all quiet" speaks for the roads too: every answer there, and no report in either
  const listed = isObj(roads?.data) && Array.isArray(roads.data["situations"]) ? roads.data["situations"].length : null;
  const calm = listed === 0 && isQuiet(lang, { gap: gapIn(r, roads) });
  return (
    `<div class="place__clear">${calm ? `<p class="place__clearlead"><span aria-hidden="true">✓</span> <strong>${esc(c.clearLead)}</strong></p>` : ""}` +
    `<ul class="place__clearlist"><li><span class="pcard__icon" aria-hidden="true">⛈</span> <strong>${esc(c.title.warnings)}</strong> — ${esc(c.warnings.clear)}</li></ul>${staleHtml(lang, r, now)}` +
    `<footer class="place__clearsrc" id="pcard-warnings-sources">${footOf(lang, r)}</footer></div>`
  );
}
