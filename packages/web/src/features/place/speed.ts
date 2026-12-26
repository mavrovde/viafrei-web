/** The card of the speed checks, and the further parts of a town's list of them. */
import { esc } from "@viafrei/design";
import type { ApiCache } from "../../api/cache.js";
import { type BlockRead, speedRowsOn, staleHtml } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { ownPageOf, type SpeedFacts, speedFactsHtml, speedFactsOf, speedNotesHtml } from "../../blocks/speed-facts.js";
import { checkDays, checkedDirection, checkPlace, heldPast, oldListOf, readTownMore, townFold, type TownMoreAsk, type TownNext, townNextOf, townPartRows, townSizes, townSpeedRows, withTownRead } from "../../blocks/speed-town.js";
import { withoutNotes } from "../../shared/credit-lines.js";
import { isSpeedNotice, speedNoticeHtml } from "../../shared/credit-notes.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { arr, isObj, num, objs, str } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { cardList, type CardView, cardWords, failedView, note, placeCard } from "./card.js";
import { ageOf, footOf, locationMap, type Row } from "./parts.js";
import { PLACE_LIMITS, PLACE_RINGS_M } from "./rules.js";

/** The rows within the card's circle, without the checks that are over: the towns' own first, then OpenStreetMap's; null when the answer does not hold them. */
function circleRows(r: BlockRead | null, now: Date): { readonly official: readonly Row[]; readonly osm: readonly Row[] } | null {
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["official"]) || !Array.isArray(r.data["osm"])) return null;
  const official = objs(speedRowsOn(arr(r.data["official"]), now)).slice(0, PLACE_LIMITS.speed);
  return { official, osm: objs(r.data["osm"]).slice(0, PLACE_LIMITS.speed - official.length) };
}

/** What one line of the list says. */
type SpeedLine = {
  /** What checks there; null for a kind without a word. */
  readonly kind: string | null;
  /** Where; null when neither a street nor a place is stated. */
  readonly place: string | null;
  readonly direction: string | null;
  /** What is checked, the limits, and the year of an old list. */
  readonly facts: readonly string[];
  /** What the town states beyond that. */
  readonly stated: SpeedFacts;
  readonly location: unknown;
};
type DatedLine = SpeedLine & { readonly days: readonly string[] };

const wordFor = (words: Readonly<Record<string, string>>, code: string | null): string | null => (code !== null && code in words ? (words[code] ?? null) : null);

/** A row's line. One of a list over a year old says which year's it is, so it never reads as a camera of today. */
function speedLine(lang: Lang, x: Row, page: string | null, now: Date): SpeedLine {
  const s = BLOCKS_COPY[lang].place.speed;
  const [limit, lorry, old] = [num(x["limitKmh"]), num(x["lorryLimitKmh"]), oldListOf(x, now)];
  const facts = [
    wordFor(s.enforces, str(x["enforces"])),
    limit === null ? null : `${String(limit)} km/h`,
    lorry === null ? null : `${s.hgv} ${String(lorry)} km/h`,
    old === null ? null : fill(old.yearly ? s.yearly : s.stale, { year: old.year }),
  ].filter((t): t is string => t !== null);
  return { kind: wordFor(s.kinds, str(x["kind"])), place: checkPlace(x), direction: checkedDirection(x), facts, stated: speedFactsOf(lang, x, page), location: x["location"] };
}

/**
 * The lines of `rows`: one for each site with a point of its own; of the rows by street alone, those that say the same
 * are one line, on which the days of an announced check are joined.
 */
export function speedLines(lang: Lang, rows: readonly Row[], pageOf: (x: Row) => string | null, now: Date): readonly DatedLine[] {
  const lines = new Map<string, SpeedLine & { readonly days: Set<string> }>();
  rows.forEach((x, i) => {
    const line = speedLine(lang, x, pageOf(x), now);
    const key = isObj(line.location) ? `site ${String(i)}` : JSON.stringify([line.kind, line.place, line.direction, line.facts, line.stated]);
    const one = lines.get(key) ?? { ...line, days: new Set<string>() };
    const days = checkDays(lang, x, now);
    if (days !== null) one.days.add(days);
    lines.set(key, one);
  });
  return [...lines.values()].map((l) => ({ ...l, days: [...l.days] }));
}

function lineItem(lang: Lang, l: DatedLine): string {
  const s = BLOCKS_COPY[lang].place.speed;
  const parts = [
    l.kind === null ? "" : `<strong>${esc(l.kind)}</strong>`,
    l.place === null ? esc(s.unnamed) : nameHtml(l.place),
    l.direction === null ? "" : fillHtml(s.direction, { d: nameHtml(l.direction) }),
    esc(l.days.join("; ")),
    ...l.facts.map((t) => esc(t)),
    ...speedFactsHtml(lang, l.stated),
  ];
  return `<li>${parts.filter((t) => t !== "").join(" · ")}${locationMap(lang, l.location)}</li>`;
}
/** The items of `rows`; the town's one page is said below the list (`speedNotesHtml`), a row's own on it. */
const speedItems = (lang: Lang, rows: readonly Row[], official: readonly Row[], now: Date): readonly string[] => speedLines(lang, rows, ownPageOf(official), now).map((l) => lineItem(lang, l));

/** What the card shows of its two reads. */
type SpeedRows = {
  readonly official: readonly Row[];
  readonly osm: readonly Row[];
  /** Whether rows by street alone are among them: such a row has no distance, so no circle may be named. */
  readonly streets: boolean;
  /** How many entries of the town's list are neither shown nor behind its fold: those with a place beyond the circle. */
  readonly beyond: number;
  /** The list's next part, which the card's fold opens; null where the list ends. */
  readonly next: TownNext | null;
};
/** The rows the card shows: those of its circle, then the town's by street (`town`: its official list by its key); null when its own read does not hold. */
export function speedRowsOf(r: BlockRead | null, town: BlockRead | null | undefined, now: Date): SpeedRows | null {
  const circle = circleRows(r, now);
  if (circle === null) return null;
  const { rows: streets, more } = townSpeedRows(town, circle.official, now);
  const { here, total } = townSizes(town);
  const next = townNextOf(town, here, heldPast(town, circle.official.map((x) => String(x["id"]))));
  return { official: [...circle.official, ...streets], osm: circle.osm, streets: streets.length > 0, beyond: Math.max(0, more - (next === null ? 0 : Math.max(0, total - here))), next };
}

const beyondHtml = (lang: Lang, n: number): string => (n === 0 ? "" : note(fill(BLOCKS_COPY[lang].place.speed.moreTown, { n })));

function speedCard(lang: Lang, r: BlockRead | null, town: BlockRead | null | undefined, now: Date, fold: boolean): CardView | null {
  const shown = speedRowsOf(r, town, now);
  if (r === null || shown === null) return failedView(lang);
  const rows = [...shown.official, ...shown.osm];
  // nothing in the circle and nothing by street: the page has no such card
  if (rows.length === 0) return null;
  const read = shown.streets || shown.next !== null ? withTownRead(r, town) : r;
  return {
    state: "rows",
    body: `<p class="pcard__note pcard__notice">${speedNoticeHtml(lang)}</p>` + cardList(speedItems(lang, rows, shown.official, now), fold) + speedNotesHtml(lang, shown.official) + beyondHtml(lang, shown.beyond) + townFold(lang, shown.next) + staleHtml(lang, read, now),
    credits: footOf(lang, { ...read, meta: withoutNotes(read.meta, isSpeedNotice) }, rows),
  };
}

/**
 * A further part of a town's speed-check list (`townFold`): its rows as the card writes them, their notes and credits,
 * then the next part's fold or the end of the list. Null when the read failed.
 */
export async function townSpeedStep(ask: TownMoreAsk, o: { readonly cache: ApiCache; readonly timeoutMs: number; readonly now?: () => Date }): Promise<string | null> {
  const { lang } = ask;
  const r = await readTownMore(o.cache, ask, { timeoutMs: o.timeoutMs });
  if (r === null || !isObj(r.data) || !Array.isArray(r.data["official"])) return null;
  const now = o.now?.() ?? new Date();
  const { rows, past } = townPartRows(r, ask.held, now);
  const { here, total } = townSizes(r);
  const next = here === 0 ? null : townNextOf(r, ask.from + here, heldPast(r, ask.held));
  const items = rows.length === 0 ? "" : `<ul class="pcard__list">${speedItems(lang, rows, rows, now).join("")}</ul>${speedNotesHtml(lang, rows)}`;
  const end = `<p class="pcard__note pager__end">${esc(fill(BLOCKS_COPY[lang].pager.listEnd, { n: total }))}</p>`;
  return items + beyondHtml(lang, past) + (next === null ? end : townFold(lang, next));
}

export const SPEED = placeCard({
  ...cardWords("speed"),
  icon: "📷",
  refresh: "byHand",
  unpaged: true,
  asks: ["speed", "speedTown"],
  view: ({ speed, speedTown }, c) => speedCard(c.lang, speed, speedTown, c.now, c.fold),
  fresh: ({ speed }, c) => ageOf(speed, c),
  ringM: PLACE_RINGS_M.speed,
  unringed: ({ speed, speedTown }, c) => speedRowsOf(speed, speedTown, c.now)?.streets === true,
  wideInThree: true,
});
