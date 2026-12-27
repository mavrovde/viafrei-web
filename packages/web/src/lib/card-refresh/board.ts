/**
 * The station board's filter (owner 2026-10-27: no Apply button). Every choice, by the form, a suggested name, a line of
 * "Linien hier" or the reset, applies IN PLACE: the board card alone is asked again under the new choices, the address
 * follows, focus stays on the control that was used, and the count is read out. A browser that cannot do that sends the
 * form or follows the link as before.
 */
import { hit } from "./card.js";
import { canStay, sayCount, setQuery } from "./charging.js";
import { refilter } from "./refresh.js";
import { boardCardOf, isOwnBoard, pairsOf, withBoard, type Pair } from "./rules.js";

/** The board's card, where it can be asked again in place; else null. */
export const boardInPlace = (): HTMLElement | null => {
  const a = canStay() ? document.getElementById("pcard-station-board") : null;
  return a?.getAttribute("data-card") ? a : null;
};
const FORM = "form.stlive__filter";
/** The choices the board's form holds now. */
export const formPairs = (form: HTMLFormElement | null): Pair[] => {
  const pairs: Pair[] = [];
  if (form !== null) new FormData(form).forEach((v, k) => pairs.push([k, (v as string).trim()]));
  return pairs;
};
export const boardForm = (a: Element): HTMLFormElement | null => a.querySelector<HTMLFormElement>(FORM);

/** The board `a` under these choices; `back` finds the control focus returns to in the fresh card. */
export const applyBoard = (a: HTMLElement, pairs: readonly Pair[], back: () => HTMLElement | null): void => {
  setQuery(withBoard(location.search || "", pairs));
  a.setAttribute("data-card", boardCardOf(a.getAttribute("data-card") ?? "", pairs));
  void refilter(a, () => {
    sayCount(a, ".stlive__count, .stpage__note");
    back()?.focus();
  });
};

const onForm = (e: Event): void => {
  const t = e.target as HTMLInputElement;
  const form = hit<HTMLFormElement>(e, FORM);
  // the name box applies on Enter or a picked suggestion, never on leaving it
  if (form === null || (e.type === "change" && t.type === "search")) return;
  const a = boardInPlace();
  if (a === null) {
    if (e.type !== "change") return;
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.submit();
    return;
  }
  e.preventDefault();
  const used = e.type === "submit" ? form.querySelector<HTMLInputElement>("input[type=search]") : t;
  const box = used !== null && (used.type === "radio" || used.type === "checkbox") ? `[value="${used.value}"]` : "";
  const same = `${FORM} [name="${used?.name ?? ""}"]${box}`;
  applyBoard(a, formPairs(form), () => a.querySelector(same));
};

const LINES = ".stlive__lines a";
const onLink = (e: MouseEvent): void => {
  const l = hit<HTMLAnchorElement>(e, "a[href]");
  const href = l?.getAttribute("href") ?? "";
  if (l === null || l.closest("#station-live") === null || l.classList.contains("pcard__refresh") || !isOwnBoard(href, location.pathname)) return;
  if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = boardInPlace();
  if (a === null) return;
  e.preventDefault();
  const outside = !a.contains(l);
  const listed = l.closest(".sheet__results") !== null;
  // a line of "Linien hier" (outside the card): it is the one chosen now
  if (outside)
    for (const x of document.querySelectorAll(LINES)) {
      if (x === l) x.setAttribute("aria-current", "true");
      else x.removeAttribute("aria-current");
    }
  applyBoard(a, pairsOf(href), () => {
    if (outside) return l;
    // a name picked from the box's list: back to the box (the list is closed again)
    if (listed) return a.querySelector(`${FORM} input[name="to"]`);
    return [...a.querySelectorAll<HTMLElement>("a[href]")].find((x) => x.getAttribute("href") === href) ?? a.querySelector(`${FORM} input, ${FORM} select`);
  });
};
export const startBoard = (): void => {
  document.addEventListener("change", onForm);
  document.addEventListener("submit", onForm);
  document.addEventListener("click", onLink);
};
