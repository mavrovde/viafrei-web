/** An exit page's two directions (`#exit-ways`, `getMotorwayExit`), in the road's first items' place in the first block. */
import { esc } from "@viafrei/design";
import { askedHtml } from "../../blocks/asked.js";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { arr, isObj, nonBlank, num, objOf, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { mapOf, type Row } from "./along-parts.js";

/** The events each direction of an exit lists (today's `EXIT_WAYS_LIST_MAX`); the rest link to "reported now". */
const EXIT_WAYS_LIST_MAX = 3;

type ExitEvent = { readonly kind: string; readonly title: string | null; /** The ids the row stands for: the report's own and its copies'. */ readonly ids: readonly string[]; /** Signed metres ahead of the junction, and how far off it is. */ readonly aheadM: number; readonly distanceM: number };
type ExitStop = { readonly kind: "charging" | "parking" | "service"; readonly name: string | null; readonly aheadM: number; readonly at: unknown };
type ExitWay = {
  readonly sense: "pos" | "neg";
  readonly towards: string | null;
  readonly events: readonly ExitEvent[];
  /** How many events are not listed. */
  readonly more: number;
  readonly stop: ExitStop | null;
};
type ExitWays = {
  /** Whether the operator's lists were read: only then may a direction say that nothing is on it. */
  readonly read: boolean;
  /** Whether they are current. */
  readonly current: boolean;
  readonly aroundM: number;
  readonly stopWithinM: number;
  readonly ways: readonly ExitWay[];
};

function wayOf(w: Row): ExitWay {
  const all = objs(w["situations"]);
  const next = objOf(w["next"]);
  return {
    sense: w["direction"] === "neg" ? "neg" : "pos",
    towards: nonBlank(objOf(w["towards"])?.["name"]),
    events: all.slice(0, EXIT_WAYS_LIST_MAX).map((s) => ({ kind: nonBlank(s["kind"]) ?? "warning", title: nonBlank(s["title"]), ids: [s["id"], ...arr(s["copies"])].filter((x) => typeof x === "string"), aheadM: num(s["aheadM"]) ?? 0, distanceM: num(s["distanceM"]) ?? 0 })),
    more: Math.max(0, all.length - EXIT_WAYS_LIST_MAX),
    stop: next === null ? null : { kind: next["kind"] === "charging" || next["kind"] === "parking" ? next["kind"] : "service", name: nonBlank(next["name"]), aheadM: num(next["aheadM"]) ?? 0, at: next["at"] },
  };
}
/** The exit's answer; null where it names no direction. */
export function exitWaysOf(data: unknown): ExitWays | null {
  const ways = isObj(data) ? objs(data["ways"]).map(wayOf) : [];
  if (!isObj(data) || ways.length === 0) return null;
  const live = nonBlank(data["live"]) ?? "unread";
  return { read: live !== "unread", current: live !== "unread" && live !== "stale", aroundM: num(data["aroundM"]) ?? 0, stopWithinM: num(data["nextWithinM"]) ?? 0, ways };
}

/** Where an event lies from the junction: "2 km after", "500 m before", or at it. */
export function aheadText(lang: Lang, e: Pick<ExitEvent, "aheadM" | "distanceM">): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  if (Math.abs(e.aheadM) < 1) return c.atJunction;
  return fill(e.aheadM > 0 ? c.after : c.before, { d: distanceText(lang, e.distanceM) });
}
function eventHtml(lang: Lang, e: ExitEvent): string {
  const words = BLOCKS_COPY[lang].mw.messages.kinds;
  const line = `<strong>${esc((words as Readonly<Record<string, string>>)[e.kind] ?? words.other)}</strong>${e.title === null ? "" : ` · ${esc(e.title)}`}`;
  return `<li class="exitways__item exitways__item--${esc(e.kind)}">${line}<br><span class="exitways__pos">${esc(aheadText(lang, e))}</span></li>`;
}
function eventsHtml(lang: Lang, w: ExitWay, aroundM: number, whole: boolean): string {
  if (w.events.length === 0) return !whole ? "" : `<p class="exitways__none">${esc(fill(BLOCKS_COPY[lang].mw.exitWays.nothing, { d: distanceText(lang, aroundM) }))}</p>`;
  const more = w.more === 0 ? "" : `<li class="exitways__more"><a class="mw-in" href="#motorway-now-t">+${String(w.more)}</a></li>`;
  return `<ul class="exitways__list">${w.events.map((e) => eventHtml(lang, e)).join("")}${more}</ul>`;
}

/** The next stop ahead, or that none lies within the answer's reach. */
function stopHtml(lang: Lang, s: ExitStop | null, withinM: number): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  if (s === null) return `<p class="exitways__next">${esc(fill(c.noStop, { d: distanceText(lang, withinM) }))}</p>`;
  const where = s.aheadM < 1 ? c.atJunction : distanceText(lang, s.aheadM);
  return `<p class="exitways__next"><strong>${esc(c.nextStop)}</strong>: ${esc(c[s.kind])}${s.name === null ? "" : ` · ${nameHtml(s.name)}`} · ${esc(where)}${mapOf(lang, s.at)}</p>`;
}

function wayHtml(lang: Lang, w: ExitWay, v: ExitWays, whole: boolean): string {
  const head = w.towards === null ? esc(w.sense === "pos" ? "→" : "←") : fillHtml(BLOCKS_COPY[lang].mw.exitWays.towards, { to: nameHtml(w.towards) });
  const id = `exit-ways-${w.sense}`;
  return `<div class="exitways__way exitways__way--${w.sense}" role="group" aria-labelledby="${id}"><h3 class="exitways__to" id="${id}">${head}</h3>${v.read ? eventsHtml(lang, w, v.aroundM, whole) : ""}${stopHtml(lang, w.stop, v.stopWithinM)}</div>`;
}

/**
 * An exit page's two directions (today's `#exit-ways`): per carriageway, headed by where it runs, up to three events
 * within the answer's reach of the junction with where each lies, a link to the rest, and the next stop ahead; "the
 * traffic cannot be read" when the operator's lists were not read, and alone where the exit's answer did not come. `whole`: these are all
 * the reports the page lists, so a direction without one may say that nothing is reported on it.
 */
export function exitWaysHtml(lang: Lang, r: BlockRead | null, whole = true): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  const unread = `<p class="exitways__unread">${esc(c.unread)}</p>`;
  return askedHtml(r, `<section id="exit-ways">${unread}</section>`, (a) => {
    const v = exitWaysOf(a.data);
    return v === null ? "" : waysHtml(lang, v, whole, v.read ? "" : unread);
  });
}

function waysHtml(lang: Lang, v: ExitWays, whole: boolean, unread: string): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  return (
    `<section id="exit-ways" aria-labelledby="exit-ways-h"><h2 class="exitways__h" id="exit-ways-h">${esc(fill(c.head, { d: distanceText(lang, v.aroundM) }))}</h2>${unread}` +
    `<div class="exitways__cols">${v.ways.map((w) => wayHtml(lang, w, v, whole)).join("")}</div></section>`
  );
}
