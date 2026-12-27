/**
 * #1081 D1: a charging filter re-fetches its card alone: the address follows the choice (so the no-script link and a
 * reload show the same), focus returns to the control that changed, and the count is read out. A form that is not in
 * such a card, or a browser that cannot, sends the form as the page without this script does (`charging-submit.ts`).
 */
import { evSubmit } from "../charging-submit.js";
import { hit } from "./card.js";
import { refilter } from "./refresh.js";
import { withCharging } from "./rules.js";
import { say } from "./voice.js";

/** Whether the browser can change the address and read a form in place. */
export const canStay = (): boolean => typeof history.replaceState === "function" && typeof FormData === "function";
/** Puts another query in the page's address, without a new history entry. */
export const setQuery = (query: string): void => history.replaceState(history.state, "", location.pathname + query + location.hash);
/** Reads out the count the fresh card carries, else that it was updated. */
export const sayCount = (a: Element, selector: string): void => {
  const line = a.querySelector(selector);
  say(line === null ? a.getAttribute("data-updated") : line.textContent);
};

const apply = (form: HTMLFormElement, a: HTMLElement): void => {
  setQuery(withCharging(location.search || "", new FormData(form)));
  const used = form.contains(document.activeElement) ? (document.activeElement as HTMLInputElement) : null;
  const same = used && `form.evf [name="${used.name}"]${used.name === "ev_op" ? "" : `[value="${used.value}"]`}`;
  void refilter(a, () => {
    sayCount(a, ".evf__count, .evf__none");
    if (same) a.querySelector<HTMLElement>(same)?.focus();
  });
};
const onForm = (e: Event): void => {
  const form = hit<HTMLFormElement>(e, "form.evf");
  if (form === null) return;
  const a = form.closest<HTMLElement>("article.pcard[data-card]");
  if (a !== null && canStay()) {
    e.preventDefault();
    apply(form, a);
  } else if (e.type === "change") evSubmit(e);
};
export const startCharging = (): void => {
  document.addEventListener("submit", onForm);
  document.addEventListener("change", onForm);
};
