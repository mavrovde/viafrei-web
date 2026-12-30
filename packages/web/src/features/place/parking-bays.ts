/** The bays for holders of a disabled person's badge, a block of the parking card. */
import { esc } from "@viafrei/design";
import { type Asked, askedHtml, unreadLine } from "../../blocks/asked.js";
import { berlinWhen, type BlockRead, instant } from "../../blocks/common.js";
import { BLOCKS_COPY, fill } from "../../blocks/copy.js";
import { creditsFor } from "../../shared/answer-credits.js";
import { distanceText } from "../../blocks/place-fuel.js";
import { showsOriginal } from "../../i18n/original.js";
import { fillHtml, nameHtml } from "../../shared/html.js";
import { isObj, num, objs, str } from "../../shared/json.js";
import { foreignHtml, foreignNotes, type ForeignText, translationOf } from "../../shared/translation.js";
import type { Lang } from "../../site/pages.js";
import { placePath } from "../../site/places.js";
import { list, note } from "./card.js";
import { locationMap, type Row } from "./parts.js";
import { familiesOf } from "./rows.js";
import { BAY_RADIUS_M } from "./rules.js";

/** A bay's address: the street with its number (not twice), then postcode and town. */
export function bayAddress(b: Row): string {
  const [street, no] = [str(b["street"]) ?? "", str(b["houseNumber"])];
  const withNo = no !== null && !street.endsWith(` ${no}`) ? `${street} ${no}`.trim() : street;
  const town = [str(b["postcode"]), str(b["city"])].filter((x) => x !== null).join(" ");
  return [withNo, town].filter((x) => x !== "").join(", ");
}

/** What a bay is known by: its sensor's reading (`current`: it holds now), or, without one, its number of spaces and the hours it is reserved in. */
type BayState = { readonly by: "sensor"; readonly text: string; readonly current: boolean } | { readonly by: "sign"; readonly spaces: number; readonly hours: ForeignText | null };
/** A site without a sensor is never said to be free, nor to have no reading. */
export function bayState(lang: Lang, b: Row, now: Date): BayState {
  if (b["sensor"] !== true) {
    const hours = str(b["reservedWhen"]);
    return { by: "sign", spaces: num(b["spaces"]) ?? 1, hours: hours === null ? null : { original: hours, translation: translationOf(b["reservedWhenTranslation"]) } };
  }
  const w = BLOCKS_COPY[lang].place.bays;
  const at = instant(b["messageAt"]);
  const t = at === null ? null : berlinWhen(lang, at, now);
  if (b["state"] === "free" || b["state"] === "occupied") return { by: "sensor", text: fill(w[b["state"]], { t: t ?? "?" }), current: true };
  return { by: "sensor", text: t === null ? w.none : fill(w.stale, { t }), current: false };
}

/** The hours a bay is reserved in. Without a translation they are still read, so they stand as published, quoted in German. */
const hoursHtml = (lang: Lang, hours: ForeignText): string => (showsOriginal(lang) ? esc(hours.original) : (foreignHtml(lang, hours, { marked: false }) ?? `<q lang="de">${esc(hours.original)}</q>`));
function stateHtml(lang: Lang, s: BayState): string {
  if (s.by === "sensor") return s.current ? `<span class="pcard__live">${esc(s.text)}</span>` : `<span class="pcard__live pcard__live--stale">${esc(s.text)}</span>`;
  const w = BLOCKS_COPY[lang].place.bays;
  return `<span class="pcard__live pcard__live--stale">${fillHtml(w.site, { when: s.hours === null ? "" : fillHtml(w.siteWhen, { w: hoursHtml(lang, s.hours) }) }, { n: s.spaces })}</span>`;
}

/** What the radius holds, in a sentence: the bays with a sensor by their reading, those without by their spaces; then who may park there. */
export function countsText(lang: Lang, counts: Row): string {
  const w = BLOCKS_COPY[lang].place.bays;
  const n = (k: string): number => num(counts[k]) ?? 0;
  const d = distanceText(lang, BAY_RADIUS_M);
  return [
    ...(n("sensors") === 0 ? [] : [fill(w.counts, { d, n: n("sensors"), free: n("free"), occupied: n("occupied") })]),
    ...(n("staticSites") === 0 ? [] : [fill(w.siteCounts, { d, sites: n("staticSites"), spaces: n("staticSpaces") })]),
    n("sensors") === 0 ? w.permitOnly : w.permit,
  ].join(" ");
}

/** The nearest bays with the counts over the radius and their own credit; "" when none is near; their head and the sentence where they did not come. `page`: the place whose German page holds the originals. */
export const baysHtml = (lang: Lang, r: Asked, now: Date, page: string | null): string =>
  askedHtml(r, `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(BLOCKS_COPY[lang].place.bays.head)}</strong></p>${unreadLine(lang)}</div>`, (a) => nearBaysHtml(lang, a, now, page));

function nearBaysHtml(lang: Lang, r: BlockRead, now: Date, page: string | null): string {
  const data = isObj(r.data) ? r.data : {};
  const bays = objs(data["bays"]);
  if (bays.length === 0) return "";
  const { bays: w, title } = BLOCKS_COPY[lang].place;
  const counts = isObj(data["counts"]) ? data["counts"] : {};
  const lines = bays.map((b) => ({ b, state: bayState(lang, b, now) }));
  const items = lines.map(({ b, state }) => {
    const [address, metres] = [bayAddress(b), num(b["distanceM"])];
    return `<li>${address === "" ? "" : `${nameHtml(address)} · `}${stateHtml(lang, state)}${metres === null ? "" : ` · ${esc(distanceText(lang, metres))}`}${locationMap(lang, b)}</li>`;
  });
  const hours = lines.flatMap(({ state }) => (state.by === "sign" && state.hours !== null ? [state.hours] : []));
  const notes = foreignNotes(lang, hours, { href: page === null ? null : `${placePath("de", page)}#pcard-parking`, of: title.parking, germanOnly: "" });
  // "(sensor)" is said of the block only when every bay counted has one
  const head = (num(counts["staticSites"]) ?? 0) === 0 ? w.head : w.headStatic;
  return `<div class="pcard__osm"><p class="pcard__note"><strong>${esc(head)}</strong></p>${list(items, "bays")}${note(countsText(lang, counts))}${notes.map((n) => `<p class="pcard__note">${n}</p>`).join("")}${creditsFor(lang, r, familiesOf(bays))}</div>`;
}
