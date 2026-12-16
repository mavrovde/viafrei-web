/**
 * A motorway card whose read was refused or late with no copy held (owner 2026-12-16, prod 0.12.14: "Die Parkplätze
 * sind gerade nicht lesbar" on the A44 page while the site's limiter was full): the page is written as before, the
 * card's error sentence in place, so a crawler and a client without script read what they read today. The card also
 * carries its own fragment's address (`data-retry`), its loading sentence beside the error (hidden) and a reserved
 * height (`.mwk--retry`, `styles/motorway-page.css`), and the page carries this script: it shows the loading sentence and
 * asks `/fragment/motorway-card` again, after `CARD_RETRY_WAITS_MS` (`WEB_CARD_RETRY_*`: two asks by default, at 1.5 s
 * and 5.25 s after the page; `WEB_CARD_RETRY=0` switches the retry off), and
 * swaps the card in once it is read; after the last failed ask the error sentence stands again.
 *
 * Bounded so it cannot add load in a burst: at most `CARD_RETRY_WAITS_MS.length` asks a card a page view, each one
 * render of the page's own reads and the asked card's reads alone (`onlyCard`) through the same site API cache and so the
 * same limiter (`fetchMotorwayPageFromApi`), where the reads the page just made are held fresh; an ask the limiter
 * refuses again answers 502 at once. Only a person's script asks it (`personAsks(…, "fragment")`, no user-agent class
 * from the edge, as `/fragment/motorway-fuel`): any other request is answered 403 before any read. While the API is
 * saturated it is behind the same overload gate as the page (`overload/challenge.ts` `GATED_FRAGMENTS`), its asks
 * counted against the client's share. Only the road page and its exit pages carry it (`motorwayRetryHref`): a choice or a
 * position is written from other reads. The fragment is never indexed and `/fragment/` is disallowed in robots.txt.
 */
import { isLang } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import type { ApiCache } from "../api/cache.js";
import { fetchMotorwayPageFromApi } from "../blocks/motorway-page.js";
import { EXIT_SEGMENT } from "./motorway.js";
import { CARD_RETRY_KINDS, type CardRetryKind } from "./motorway-retry-href.js";

export { CARD_RETRY_KINDS, CARD_RETRY_ON, CARD_RETRY_ROUTE, CARD_RETRY_WAITS_MS, cardRetryWaitsOf, motorwayRetryHref, type CardRetryKind } from "./motorway-retry-href.js";
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import { AGENT_CLASS_HEADER } from "./agent-class.js";
import { personAsks } from "./fuel-refresh.js";

/** Headers of every answer: one card of one page view, never kept, never indexed. */
export const CARD_RETRY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

export type CardRetryAsk = { readonly lang: Lang; readonly road: string; readonly exit: string | null; readonly card: CardRetryKind };

/** A request read, or null when it is malformed. */
export function cardRetryAskOf(params: URLSearchParams): CardRetryAsk | null {
  const lang = params.get("lang") ?? "";
  const road = params.get("road") ?? "";
  const card = params.get("card") ?? "";
  const exit = params.get("exit");
  if (!isLang(lang) || !/^A[1-9][0-9]{0,2}$/u.test(road) || !(CARD_RETRY_KINDS as readonly string[]).includes(card)) return null;
  if (exit !== null && !EXIT_SEGMENT.test(exit)) return null;
  return { lang, road, exit, card: card as CardRetryKind };
}

/** The card's `<section>` in a page's fragment, whole (its nested sections counted), or null. */
export function cardSectionOf(html: string, id: string): string | null {
  const at = new RegExp(`<section\\b[^>]* id="${id}"`, "u").exec(html);
  if (at === null) return null;
  const tags = /<\/?section\b/gu;
  tags.lastIndex = at.index;
  let depth = 0;
  for (let m = tags.exec(html); m !== null; m = tags.exec(html)) {
    depth += m[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(at.index, html.indexOf(">", m.index) + 1);
  }
  return null;
}

export type CardRetryOptions = { readonly cache: ApiCache; readonly timeoutMs: number; readonly endsAt?: number; readonly now?: () => Date };

/**
 * The card read again: 200 with its section, 502 while its read still fails (the card again carries `data-retry`) or
 * the page's own reads fail, 404 for a road, exit or card the page does not show, 400 for a malformed ask, 403 for an
 * ask that is not a person's script (`personAsks(…, "fragment")` and no user-agent class), before any read.
 */
export async function cardRetryRoute(request: Request, o: CardRetryOptions): Promise<Response> {
  const refuse = (status: number): Response => new Response("", { status, headers: CARD_RETRY_HEADERS });
  const ask = cardRetryAskOf(new URL(request.url).searchParams);
  if (ask === null) return refuse(400);
  const person = (request.headers.get(AGENT_CLASS_HEADER) ?? "").trim() === "" && personAsks({ method: request.method, headers: request.headers, url: request.url }, "fragment");
  if (!person) return refuse(403);
  const r = await fetchMotorwayPageFromApi(ask.lang, ask.road, o.cache, { timeoutMs: o.timeoutMs, ...(o.endsAt === undefined ? {} : { endsAt: o.endsAt }), paging: { open: null }, onlyCard: ask.card, ...(ask.exit === null ? {} : { segment: ask.exit }) }, o.now);
  if (r.kind === "unavailable") return refuse(502);
  if (r.kind !== "page") return refuse(404);
  const card = cardSectionOf(r.html, `mwk-${ask.card}`);
  if (card === null) return refuse(404);
  if (/^<section\b[^>]*\sdata-retry="/u.test(card)) return refuse(502);
  return new Response(card, { status: 200, headers: CARD_RETRY_HEADERS });
}

/**
 * The script: each `section.mwk[data-retry]` shows its loading sentence (the second `.motorway__error`), asks its
 * fragment after each of the waits in `data-retry-waits` until one answers 200, then swaps the card in (focus is
 * never moved; a polite live region is not used: the card's own head names it) and tells `vf:loaded`. A 4xx ends the
 * asks at once; after the last failed ask the error sentence stands again. It stores nothing and sends nothing else.
 */
export const CARD_RETRY_JS = `function retry(a) {
  var url = a.getAttribute("data-retry");
  var waits = String(a.getAttribute("data-retry-waits") || "").split(",").map(Number).filter(function (n) { return n > 0; });
  a.removeAttribute("data-retry");
  var ps = a.querySelectorAll(".motorway__error");
  var err = ps[0], wait = ps[1];
  function show(p, q) { if (!p || !q) return; q.hidden = true; q.removeAttribute("role"); p.hidden = false; p.setAttribute("role", "status"); }
  show(wait, err);
  var n = 0;
  function ask() {
    if (n >= waits.length) { show(err, wait); return; }
    setTimeout(function () {
      n += 1;
      fetch(url, { credentials: "same-origin" }).then(function (r) {
        if (r.status === 200) return r.text();
        if (r.status < 500) n = waits.length;
        return null;
      }).then(function (html) {
        if (html === null) { ask(); return; }
        var t = document.createElement("template");
        t.innerHTML = html;
        var s = t.content.firstElementChild;
        if (!s || s.id !== a.id) { show(err, wait); return; }
        a.replaceWith(s);
        try { document.dispatchEvent(new CustomEvent("vf:loaded")); } catch (e) {}
      }).catch(function () { ask(); });
    }, waits[n]);
  }
  ask();
}
Array.prototype.forEach.call(document.querySelectorAll("section.mwk[data-retry]"), retry);`;

/** The script for a page whose fragment carries a card to ask again. */
export function cardRetryScript(): string {
  return `(${INLINE_SCRIPTS.mwretry})();`;
}

/** Whether a fragment carries a card to ask again. */
export const carriesCardRetry = (html: string): boolean => /<section class="pcard mwk[^"]*" [^>]*data-retry="/u.test(html);
