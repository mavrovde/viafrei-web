/**
 * 2.4.6 (owner: a station page never 503s because a part is slow): a part of an object's page that was not ready inside
 * the page's deadline is in its loading state. The page asks for ITSELF again (the server finished the read meanwhile,
 * so it is answered from its cache), and each part the answer carries ready is put in place of its loading block. After
 * the last try a part still loading says its error sentence. Focus and scroll are not touched: nothing above moves.
 */
import { askAgain, RETRY_WAITS_MS } from "../fragment-retry.js";
import { scan } from "./refresh.js";
import { tell } from "./voice.js";

const LOADING = "stpart--loading";
/** The static part carries the live part inside it. */
const PARTS = ["station", "station-live", "place-cards"];
const isLoading = (el: Element): boolean => el.classList.contains(LOADING);
/** The loading parts of an object's page (a station's, #1188: and every page with the around block); another page's own loading blocks are its own scripts' business. */
const loadingParts = (): readonly HTMLElement[] =>
  document.getElementById("station") === null && document.getElementById("vf-around") === null ? [] : PARTS.flatMap((id) => {
        const el = document.getElementById(id);
        return el !== null && isLoading(el) ? [el] : [];
      });

/** A block's two sentences: the error first (what a page without script says), the loading one second. */
const sayLoading = (el: Element, loading: boolean): void => {
  const [error, wait] = el.querySelectorAll<HTMLElement>(":scope > p");
  if (error === undefined || wait === undefined) return;
  error.hidden = loading;
  wait.hidden = !loading;
  (loading ? error : wait).removeAttribute("role");
  (loading ? wait : error).setAttribute("role", "status");
};
const giveUp = (el: Element): void => {
  sayLoading(el, false);
  el.classList.remove(LOADING);
  el.classList.add("is-error");
};

/** Puts every part the answer carries ready in place of its loading block; a live part already in place is kept. */
const fillFrom = (answer: Document): void => {
  let swapped = false;
  for (const el of loadingParts()) {
    const ready = el.isConnected ? answer.getElementById(el.id) : null;
    if (ready === null || isLoading(ready)) continue;
    const put = document.importNode(ready, true);
    const live = el.id === "station" ? document.getElementById("station-live") : null;
    if (live !== null && !isLoading(live)) put.querySelector("#station-live")?.replaceWith(live);
    el.replaceWith(put);
    swapped = true;
  }
  if (!swapped) return;
  scan();
  tell("vf:swapped");
};
/** One ask of the page itself; how many parts are still loading is its answer. */
const askPage = async (): Promise<number> => {
  // x-vf-fill: the re-ask is no visit, and the access log leaves it out
  const r = await fetch(location.pathname + location.search, { credentials: "same-origin", headers: { accept: "text/html", "x-vf-fill": "1" } });
  const html = r.status === 200 ? await r.text() : "";
  if (html && typeof DOMParser === "function") fillFrom(new DOMParser().parseFromString(html, "text/html"));
  return loadingParts().length;
};

/** #1224: the page printed the parts as loading, so that was the first ask: the next one waits. */
export const startFill = async (): Promise<void> => {
  const parts = loadingParts();
  if (parts.length === 0) return;
  for (const el of parts) sayLoading(el, true);
  await askAgain(window, askPage, (left) => left !== 0, RETRY_WAITS_MS, true);
  loadingParts().forEach(giveUp);
};
