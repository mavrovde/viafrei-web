/** An exit page's two directions (`#exit-ways`, `getMotorwayExit`), in the road's first items' place in the first block. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { isObj, nonBlank, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { mapOf, numOr, strOr } from "./along-parts.js";

/** The events each direction of an exit lists (today's `EXIT_WAYS_LIST_MAX`); the rest link to "reported now". */
const EXIT_WAYS_LIST_MAX = 3;

/** Where a situation lies from the junction: "2 km after", "500 m before", or at it. */
function aheadText(lang: Lang, aheadM: number, distanceM: number): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  if (Math.abs(aheadM) < 1) return c.atJunction;
  return fill(aheadM > 0 ? c.after : c.before, { d: distanceText(lang, distanceM) });
}

function stopHtml(lang: Lang, next: Record<string, unknown> | null, withinM: number): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  if (next === null) return `<p class="exitways__next">${esc(fill(c.noStop, { d: distanceText(lang, withinM) }))}</p>`;
  const kind = next["kind"] === "charging" ? c.charging : next["kind"] === "parking" ? c.parking : c.service;
  const name = nonBlank(next["name"]);
  const ahead = numOr(next["aheadM"], 0);
  const where = ahead < 1 ? esc(c.atJunction) : esc(distanceText(lang, ahead));
  return `<p class="exitways__next"><strong>${esc(c.nextStop)}</strong>: ${esc(kind)}${name === null ? "" : ` · ${nameHtml(name)}`} · ${where}${mapOf(lang, next["at"])}</p>`;
}

function wayHtml(lang: Lang, w: Record<string, unknown>, live: string, aroundM: number, withinM: number): string {
  const c = BLOCKS_COPY[lang].mw.exitWays;
  const words = BLOCKS_COPY[lang].mw.messages.kinds;
  const kinds = words as Readonly<Record<string, string>>;
  const sense = w["direction"] === "neg" ? "neg" : "pos";
  const to = isObj(w["towards"]) ? nonBlank(w["towards"]["name"]) : null;
  const head = to === null ? esc(sense === "pos" ? "→" : "←") : fillHtml(c.towards, { to: nameHtml(to) });
  const id = `exit-ways-${sense}`;
  const all = objs(w["situations"]);
  const listed = all.slice(0, EXIT_WAYS_LIST_MAX);
  const rest = all.length - listed.length;
  const events =
    live === "unread"
      ? ""
      : listed.length === 0
        ? `<p class="exitways__none">${esc(fill(c.nothing, { d: distanceText(lang, aroundM) }))}</p>`
        : `<ul class="exitways__list">${listed
            .map((s) => {
              const kind = strOr(s["kind"], "warning");
              const title = nonBlank(s["title"]);
              const line = `<strong>${esc(kinds[kind] ?? words.other)}</strong>${title === null ? "" : ` · ${esc(title)}`}`;
              return `<li class="exitways__item exitways__item--${esc(kind)}">${line}<br><span class="exitways__pos">${esc(aheadText(lang, numOr(s["aheadM"], 0), numOr(s["distanceM"], 0)))}</span></li>`;
            })
            .join("")}${rest > 0 ? `<li class="exitways__more"><a class="mw-in" href="#motorway-now-t">+${String(rest)}</a></li>` : ""}</ul>`;
  return `<div class="exitways__way exitways__way--${sense}" role="group" aria-labelledby="${id}"><h3 class="exitways__to" id="${id}">${head}</h3>${events}${stopHtml(lang, isObj(w["next"]) ? w["next"] : null, withinM)}</div>`;
}

/**
 * An exit page's two directions (today's `#exit-ways`): per carriageway, headed by where it runs, up to three events
 * within the answer's reach of the junction with where each lies, a link to the rest, and the next stop ahead; "the
 * traffic cannot be read" when the operator's lists were not read. Nothing when the read failed.
 */
export function exitWaysHtml(lang: Lang, r: BlockRead | null): string {
  if (r === null || !isObj(r.data)) return "";
  const d = r.data;
  const c = BLOCKS_COPY[lang].mw.exitWays;
  const ways = objs(d["ways"]);
  if (ways.length === 0) return "";
  const live = strOr(d["live"], "unread");
  const aroundM = numOr(d["aroundM"], 0);
  const withinM = numOr(d["nextWithinM"], 0);
  const unread = live === "unread" ? `<p class="exitways__unread">${esc(c.unread)}</p>` : "";
  return (
    `<section id="exit-ways" aria-labelledby="exit-ways-h"><h2 class="exitways__h" id="exit-ways-h">${esc(fill(c.head, { d: distanceText(lang, aroundM) }))}</h2>${unread}` +
    `<div class="exitways__cols">${ways.map((w) => wayHtml(lang, w, live, aroundM, withinM)).join("")}</div></section>`
  );
}
