/**
 * #1147: the departures/arrivals tabs of the station board. The server renders both panels and a hidden tab list; here
 * the list is shown and the panel not chosen is hidden. A tab is chosen by a click or the arrow keys (the WAI-ARIA tabs
 * pattern with automatic activation), and the board is then asked again under that side, the name dropped (a
 * destination is no origin).
 */
import { applyBoard, boardForm, boardInPlace, formPairs } from "./board.js";
import { hit } from "./card.js";
import { tabAfter } from "./rules.js";

type Tabs = readonly HTMLElement[];
const isChosen = (t: Element): boolean => t.getAttribute("aria-selected") === "true";
const showTab = (t: HTMLElement | undefined, all: Tabs): void => {
  for (const x of all) {
    const on = x === t;
    x.setAttribute("aria-selected", String(on));
    x.tabIndex = on ? 0 : -1;
    const panel = document.getElementById(x.getAttribute("aria-controls") ?? "");
    if (panel !== null) panel.hidden = !on;
  }
};
const chooseTab = (t: HTMLElement, all: Tabs): void => {
  if (isChosen(t)) return;
  showTab(t, all);
  t.focus();
  const a = boardInPlace();
  if (a === null) return;
  const pairs = formPairs(boardForm(a)).filter(([k]) => k !== "side" && k !== "to");
  const { id } = t;
  applyBoard(a, [...pairs, ["side", id.endsWith("-tab-arr") ? "arr" : ""]], () => {
    showTabs();
    return document.getElementById(id);
  });
};

/** The tab lists already wired. */
const wired = new WeakSet<Element>();
/** Wires every tab list of the page the script does not know yet. */
export const showTabs = (): void => {
  for (const list of document.querySelectorAll<HTMLElement>(".stlive__tabs[role=tablist]")) {
    if (wired.has(list)) continue;
    wired.add(list);
    const all: Tabs = [...list.querySelectorAll<HTMLElement>("[role=tab]")];
    showTab(all.filter(isChosen).pop() ?? all[0], all);
    list.hidden = false;
    list.addEventListener("click", (e) => {
      const t = hit(e, "[role=tab]");
      if (t !== null) chooseTab(t, all);
    });
    list.addEventListener("keydown", (e) => {
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? undefined : all[tabAfter(e.key, at, all.length)];
      if (next === undefined) return;
      e.preventDefault();
      chooseTab(next, all);
    });
  }
};
