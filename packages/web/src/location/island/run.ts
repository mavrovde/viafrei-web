/**
 * The location island of the home, the place pages, the motorway pages and the header (#564 § 1–3, § 6, § 9): no
 * framework, no request to anybody but this origin, and nothing that leaves the device except "cards for area X".
 *
 *  1. The remembered choice of this device wins over what the server rendered (`start.ts`). The ladder: a choice made
 *     now > a remembered CHOICE ("manual" or "germany", which no fix and no IP guess replaces) > a browser fix (on a
 *     standing permission only) > a remembered browser area > the IP guess > all of Germany.
 *  2. The device storage is written ONLY as the direct result of a click in this page's own bar (owner 2026-10-13, "c";
 *     `memory.ts`), and "forget place" deletes it all. An entry carries the month it was last used and goes after
 *     twelve (#706, `kept.ts`).
 *  3. The browser is never made to ask by itself (v2.0.10; `locate.ts`): its question appears only after a click on
 *     "use my location". A position is rounded to the ~500 m cell on the device before anything is sent; one lookup
 *     after a click sends the exact one (#1171), stored nowhere.
 *  4. The bar (#1112; `choose.ts`, `chips.ts`, `suggest.ts`): one field with suggestions, "use my location", the recent
 *     places as chips, "forget place". Every chip is an ordinary link that works without JavaScript.
 *  5. An ask says HOW its place was obtained (`how`, #564): the server asks for that place's fresh fuel prices only for
 *     a visitor's own request (owner 2026-10-12). On a page the home's automatic reload opened every load says "held"
 *     until the visitor touches the bar.
 *
 * The parts are modules; the build joins them into ONE function that closes over nothing (`scripts/inline-min.ts`),
 * which the island's file and the inline script print (`location/island.ts`), and `test/location.test.ts` runs that very
 * text. What is decided is a function of values (`fix`, `kept`, `links`, `state`, `words`, `answer`) with tests of its
 * own; the others do it to the page.
 */
import type { askAgain } from "../../lib/fragment-retry.js";
import { setRadius } from "./cards.js";
import { showChips } from "./chips.js";
import { chooseGermany, choosePlace, forgetAll, makeMine, pick } from "./choose.js";
import type { IslandRunConfig } from "./config.js";
import { monthOf } from "./kept.js";
import { chargingIn, isAutomatic, withoutAutomatic } from "./links.js";
import { locate } from "./locate.js";
import { tidy } from "./memory.js";
import { setOwn } from "./motorway.js";
import { byId, hrefOf, onClick, setQuery, show, tell, type Browser, type Island } from "./page.js";
import { filled } from "./pill.js";
import { holdCards, start } from "./start.js";
import { stateOf } from "./state.js";
import { wireSuggestions } from "./suggest.js";

/** The island's page as it stands when the island begins; null without a pill to name a place in. */
const pageFor = (w: Browser, cfg: IslandRunConfig, retry_: typeof askAgain, waits_: readonly number[], month_: number, quiet: boolean, charging_: string): Island | null => {
  const d = w.document;
  const $ = (id: string): HTMLElement | null => byId({ d_: d }, id);
  const pill_ = $("place-pill");
  if (pill_ === null) return null;
  const { server, around } = cfg;
  const slot = $("place-slot");
  const pillName_ = $("place-pill-label");
  const pillHow_ = $("place-pill-how");
  const list_ = $("place-recent");
  const listName_ = $("place-chips-l");
  const header_ = cfg.header === true || slot === null;
  const text = pillName_?.textContent ?? "";
  const name = around ? (server.label ?? "") : text;
  // a path of this site, whatever the link says: one slash of ours before it
  const base_ = `/${hrefOf($("place-scope-de")).replace(/\?scope=de$/, "").replace(/^[/\\]+/, "") || cfg.lang}`;
  return {
    ...stateOf(server, name, cfg.rd, quiet),
    w_: w,
    d_: d,
    cfg_: cfg,
    words_: cfg.labels,
    road_: around,
    header_,
    onPlace_: server.source === "page",
    month_,
    charging_,
    base_,
    retry_,
    waits_,
    pill_,
    pillName_,
    pillHow_,
    live_: $("place-live"),
    slot_: slot === null || header_ ? d.createElement("div") : slot,
    kept_: $("place-kept"),
    note_: $("place-geo-msg"),
    mine_: $("place-mine"),
    input_: $("place-hq"),
    list_,
    listName_,
    popular_: { html_: list_?.innerHTML ?? "", name_: listName_?.textContent ?? "" },
    held_: { text_: text, name_: name, how_: pillHow_?.textContent ?? "", href_: hrefOf(pill_) || base_ },
    signed_: {},
    links_: new Map(),
    plain_: null,
  };
};

/** What the visitor may press in the bar. */
const wireBar = (i: Island, bar: HTMLElement): void => {
  onClick(i.pill_, (e) => {
    e.preventDefault();
    // the visitor is here now: what they choose in the bar is their request
    i.quiet_ = false;
    void choosePlace(i);
  });
  onClick(bar, (e) => pick(i, e));
  // #1112: Space presses a chip as Enter does (a chip is a link)
  bar.addEventListener("keydown", (e) => {
    const a = e.key === " " ? (e.target as Element | null)?.closest<HTMLElement>("a.place-opt") : null;
    if (!a) return;
    e.preventDefault();
    a.click();
  });
  // "use my location": the bar's button (shown once this script runs) and the IP guess's confirm row: the only path to the browser's own question
  show(byId(i, "place-geo"), true);
  for (const id of ["place-geo", "place-cgeo"])
    onClick(byId(i, id), () => {
      i.quiet_ = false;
      locate(i, true, null, () => undefined);
    });
  onClick(byId(i, "place-scope-de"), (e) => {
    e.preventDefault();
    chooseGermany(i);
  });
  onClick(byId(i, "place-forget"), () => forgetAll(i));
  wireSuggestions(i, i.input_ as HTMLInputElement | null);
  // #1186: `vf:recent`: an entry stored before the types was upgraded (`lib/recent-kinds.ts`)
  for (const e of ["vf:place", "vf:recent"]) i.d_.addEventListener(e, () => showChips(i));
  showChips(i);
};

/** Runs the island on the page of `w`; `retry` and its `waits` are the one ask-again of a part that did not answer (#1224). */
export function placeIsland(w: Browser, cfg: IslandRunConfig, retry: typeof askAgain, waits: readonly number[]): void {
  const { search } = w.location;
  const month = monthOf(w.Date.now());
  // the mark is taken off the address, so the visitor's own reload is a visitor's request again
  const quiet = isAutomatic(search);
  if (quiet) setQuery(w, withoutAutomatic(search));
  tidy(w, month);
  const i = pageFor(w, cfg, retry, waits, month, quiet, chargingIn(search));
  if (i === null) return;
  const onEvent = (name: string, f: (detail: unknown) => void): void => i.d_.addEventListener(name, (e) => f((e as CustomEvent<unknown> | null)?.detail));
  // #901 review: a script that starts after a `vf:pos` went out asks, and is answered with where the island stands
  if (i.road_) onEvent("vf:pos-ask", () => tell(i, "vf:pos", { on: i.own_ }));
  setOwn(i, false);
  holdCards(i);
  onEvent("vf:radius", (d) => setRadius(i, (d as { readonly r?: unknown } | null)?.r));
  onEvent("vf:filled", (d) => filled(i, d as Parameters<typeof filled>[1]));
  onClick(i.mine_, () => makeMine(i));
  onClick(byId(i, "place-kept-forget"), () => forgetAll(i));
  const bar = byId(i, "place-bar");
  if (bar !== null) wireBar(i, bar);
  void start(i);
}
