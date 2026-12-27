/**
 * How a visit begins. Before the first paint (`holdCards`): a remembered place that differs from the server's holds the
 * server's cards back, so the page never jumps from the IP's place to the visitor's (owner 2026-10-12). Then (`start`)
 * the ladder decides which place it is (`rungOf`).
 */
import { load, ownShown, settle } from "./cards.js";
import { showStar } from "./chips.js";
import { putInHeader } from "./choose.js";
import { backFrom, type KeptPlace } from "./kept.js";
import { locate } from "./locate.js";
import { forget, keptNow, touch } from "./memory.js";
import { showKept, type Island } from "./page.js";
import { hold, reveal, setPill, unhold } from "./pill.js";
import { isFixed, noPlace, rungOf } from "./state.js";

/** The first step, run before anything is awaited. */
export const holdCards = (i: Island): void => {
  const kept = isFixed(i.cfg_.server.source) ? null : keptNow(i);
  if (kept?.at === null) {
    // "Ganz Deutschland" chosen before: kept like a chosen place, the server's cards go before the first paint
    i.back_ = backFrom(kept) ?? i.back_;
    i.slot_.innerHTML = "";
    Object.assign(i, noPlace());
    setPill(i, null, "none");
    showKept(i, true);
    return;
  }
  // a kept browser area is held until the permission is known: a standing grant swaps ONCE, to the fix
  if (!i.header_ && kept !== null && (kept.at !== i.shown_ || kept.how === "browser")) hold(i, kept);
};

const permission = async (i: Island): Promise<string> => {
  try {
    return (await i.w_.navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    return "prompt";
  }
};

/** #1153: the header alone: the remembered place, named; nothing asked, nothing loaded, nothing told. */
const startHeader = (i: Island): void => {
  const kept = keptNow(i);
  if (kept !== null && kept.at !== null) putInHeader(i, kept.at, kept.label, "saved");
  showKept(i, kept !== null);
  // #1186: on the page of the object the last click found the visitor at, its ★ keeps that object
  showStar(i);
};
/** The address or the page names the place: nothing is loaded over it. */
const startFixed = (i: Island): void => {
  const kept = keptNow(i);
  const germany = i.cfg_.server.source === "germany";
  showKept(i, kept !== null);
  showStar(i);
  // #1088: `?scope=de` keeps the remembered place as the one the place radio goes back to, loaded only on a click
  if (kept !== null && germany) i.back_ = kept.at === null ? (backFrom(kept) ?? i.back_) : { at: kept.at, how: kept.how, label: kept.label };
  if (germany || (i.onPlace_ && kept?.at === null)) setPill(i, null, "none");
  // #1187: a place page is its place's cards; the pill stays the visitor's own place, never the page's
  else if (i.onPlace_ && kept !== null) setPill(i, kept.label, "saved", kept.at);
  settle(i);
};

/** The kept place: its cards, unless they are the ones shown. */
const showKeptPlace = async (i: Island, kept: KeptPlace): Promise<void> => {
  if (kept.at === i.shown_) {
    i.source_ = "saved";
    setPill(i, kept.label, "saved", kept.at);
    reveal(i);
    if (kept.how === "browser") ownShown(i);
  } else if (await load(i, kept.at, "saved")) {
    i.source_ = "saved";
    reveal(i);
  }
  // #1153: said whether or not its cards came: the line is about this device, not about the cards
  showKept(i, true);
};

export const start = async (i: Island): Promise<void> => {
  if (i.header_) return startHeader(i);
  if (isFixed(i.cfg_.server.source)) return startFixed(i);
  // armed BEFORE the permission query: a query that never settles must not leave the rung untold
  i.w_.setTimeout(() => settle(i), i.cfg_.settleMs);
  const allowed = await permission(i);
  let kept = keptNow(i);
  // a browser-found area goes when the position is BLOCKED for this site (data-steward 2026-10-12, L2: Art. 7(3) GDPR);
  // only "denied": a one-visit grant reads "prompt" on the next load, and that is no withdrawal
  if (kept?.how === "browser" && allowed === "denied") {
    forget(i, false);
    kept = null;
  }
  if (kept !== null) touch(i, kept);
  const rung = rungOf(allowed, kept);
  if (rung === "fix") return locate(i, false, kept as KeptPlace | null, () => settle(i));
  if (rung !== "germany") {
    if (kept !== null) await showKeptPlace(i, kept as KeptPlace);
    // not swapped (nothing kept, or the load failed): the server's cards and pill, as rendered
    unhold(i);
  }
  settle(i);
};
