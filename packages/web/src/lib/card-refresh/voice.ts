/** What the script says: to a screen reader, through one polite line at the page's end, and to the page's other scripts. */
import type { Limits } from "./card.js";

const LIVE = "vf-card-live";
/** How long the line stands empty first, so the same sentence is read out again. */
const PAUSE_MS = 50;
export const say = (text: string | null | undefined): void => {
  if (!text) return;
  let live = document.getElementById(LIVE);
  if (live === null) {
    live = document.createElement("p");
    live.id = LIVE;
    live.className = "visually-hidden";
    live.setAttribute("aria-live", "polite");
    document.body.appendChild(live);
  }
  const line = live;
  line.textContent = "";
  setTimeout(() => {
    line.textContent = text;
  }, PAUSE_MS);
};

export type How = "auto" | "manual" | "filter";
/** Tells the page's other scripts; a browser without CustomEvent tells nothing. */
export const tell = (name: "vf:loaded" | "vf:swapped" | "vf:card-refresh", init?: CustomEventInit): void => {
  try {
    document.dispatchEvent(new CustomEvent(name, init));
  } catch {
    /* nobody is told */
  }
};
/** Tells the consent script of a refresh: an automatic one in its share only, a filter's re-fetch never (#1081 D10). */
export const count = (a: Element, how: How, changed: boolean, limits: Limits): void => {
  if (how === "filter" || (how === "auto" && Math.random() >= limits.sample)) return;
  tell("vf:card-refresh", { detail: { card: a.id.replace(/^pcard-/, ""), how, result: changed ? "changed" : "unchanged" } });
};
