/** The card of the signed detours (`mwk-detours`), with the operator's switched strategies under them. */
import { esc } from "@viafrei/design";
import type { BlockRead } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { cardHtml, freshHtml, listHtml, unreadCard } from "../../blocks/motorway-card.js";
import { junctionAnchor } from "../../blocks/motorway-first.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { gapIn } from "../../blocks/quiet.js";
import { showsOriginal } from "../../i18n/original.js";
import { creditsFor, withAnswer } from "../../shared/answer-credits.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { nonBlank, objs } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";
import { type AlongJunction, failed, familiesOf, junctionOf, mapOf, numOr, partOf, strOr, withheld } from "./along-parts.js";

/** The operator's switched strategies as the detours card holds them: how many, and their lists, each with its source's own time and credit. */
export type SwitchedBlock = { readonly n: number; readonly html: string };

/** One standing detour's end, linked to its junction's route row when the answer places it there. */
function standingEnd(no: unknown, name: unknown, j: AlongJunction | null): string {
  const label = [nonBlank(no), nonBlank(name)].filter((x): x is string => x !== null).join(" ");
  if (label === "") return "";
  return j === null ? nameHtml(label) : `<a class="mw-in" href="#${esc(junctionAnchor(j))}">${nameHtml(label)}</a>`;
}

/** A detour the Land messages sign: its way, for whom, and the message's own words on the German page. */
function signedDetourHtml(lang: Lang, x: Record<string, unknown>): string {
  const d = BLOCKS_COPY[lang].mw.detours;
  const via = nonBlank(x["via"]);
  const said = [nonBlank(x["title"]), nonBlank(x["place"])].filter((s): s is string => s !== null).join(" — ");
  const viaHtml = via === null ? "" : ` · ${fillHtml(d.via, { via: nameHtml(via) })}`;
  const vehicles = x["vehiclesOnly"] === true ? ` · ${esc(d.vehicles)}` : "";
  const words = showsOriginal(lang) && said !== "" ? ` · <q lang="de">${esc(said)}</q>` : "";
  return `<li><strong>${esc(d.signed)}</strong>${viaHtml}${vehicles}${words}${mapOf(lang, x["location"])}</li>`;
}

/** A standing detour (Baden-Württemberg's): its U number, the junctions it lies between and its direction. */
function standingDetourHtml(lang: Lang, x: Record<string, unknown>): string {
  const d = BLOCKS_COPY[lang].mw.detours;
  const a = standingEnd(x["fromNumber"], x["from"], junctionOf(x["fromJunction"]));
  const b = standingEnd(x["toNumber"], x["to"], junctionOf(x["toJunction"]));
  const between = a !== "" && b !== "" ? ` · ${fillHtml(d.between, { a, b })}` : "";
  const dir = nonBlank(x["direction"]);
  const dirHtml = dir === null ? "" : ` · ${nameHtml(dir)}`;
  return `<li><strong>${fillHtml(d.bw, { u: nameHtml(strOr(x["uNumber"], "")) })}</strong>${between}${dirHtml}</li>`;
}

/** Hamburg's motorway detours nearby under their own head; "" for none. */
function nearDetoursHtml(lang: Lang, near: readonly Record<string, unknown>[]): string {
  if (near.length === 0) return "";
  const d = BLOCKS_COPY[lang].mw.detours;
  const rows = near.map((x) => {
    const street = nonBlank(x["detail"]);
    const nearest = street === null ? "" : `${fillHtml(d.nearest, { street: nameHtml(street) })}; `;
    return `<li>${nameHtml(strOr(x["name"], ""))} (${nearest}${esc(distanceText(lang, numOr(x["distanceM"], 0)))})${mapOf(lang, x["location"])}</li>`;
  });
  return `<div><p class="pcard__subhead">${esc(d.hhHead)}</p><ul class="pcard__list">${rows.join("")}</ul></div>`;
}

/**
 * The signed detours: the Land messages' detours (North Rhine-Westphalia's), the standing ones of Baden-Württemberg
 * (every one) and Hamburg's motorway detours nearby; the signage note before, the coverage
 * note after. `told`: the answer that holds the Land messages. The card stands whenever the part answers, as today's does. `switched`: the operator's strategies in force
 * (`motorway-strategies.ts`), under the signed detours and counted with them; they stand also when the part does not answer.
 */
export function detoursCard(lang: Lang, r: BlockRead | null, told: BlockRead | null, now: Date, switched: SwitchedBlock | null = null): string {
  const p = partOf(r, "detours");
  if (r === null || p === null || withheld(p) || failed(p)) {
    if (switched !== null) return cardHtml(lang, "detours", BLOCKS_COPY[lang].mw.cards.kind.detours, switched.n, "", switched.html);
    return p !== null && failed(p) ? unreadCard(lang, "detours") : "";
  }
  const c = BLOCKS_COPY[lang].mw;
  const d = c.detours;
  const messages = partOf(told, "messages");
  const signed = messages === null ? [] : objs(messages["detours"]);
  // the messages' answer counts for the card only with a row of it; without one, that it did not come leaves "none" unsaid
  const own = told === null || signed.length === 0 ? r : withAnswer(r, told);
  const unheard = told === null || messages === null || failed(messages) || gapIn(r, told);
  // every standing detour is listed (prod 2026-12-15: the card stopped at 8 and only counted the rest)
  const standing = objs(p["standing"]);
  const near = objs(p["items"]);
  const rows = [...signed.map((x) => signedDetourHtml(lang, x)), ...standing.map((x) => standingDetourHtml(lang, x))];
  const n = rows.length + near.length;
  const counted = n + (switched?.n ?? 0);
  const credits = n === 0 ? "" : creditsFor(lang, own, familiesOf([...signed, ...standing, ...near]));
  return cardHtml(
    lang,
    "detours",
    c.cards.kind.detours,
    counted === 0 && unheard ? null : counted,
    freshHtml(lang, own, now),
    (n === 0 ? "" : `<p class="motorway__note">${esc(d.signage)}</p>`) + (rows.length === 0 ? "" : listHtml(rows)) + nearDetoursHtml(lang, near) + `<p class="motorway__note">${esc(d.coverage)}</p>` + credits + (switched?.html ?? ""),
  );
}
