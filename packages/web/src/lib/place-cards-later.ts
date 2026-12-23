/**
 * The place cards of an object page read in the BROWSER (owner 2026-12-21): a charging site's, a fuel station's, a
 * station's and a motorway exit's around block. An unlabelled fleet (a Safari user agent with no bot token, ~10k
 * charging pages an hour) had every server render read the card bundle (`listPlaceCards`) and held the site's API
 * permits; so only a VERIFIED search engine or AI assistant (`currentAgentClass() === "search"`, decided by the edge's
 * marker or nginx's range check, `overload/verified-class.ts`) still gets the cards in the document, as before.
 * Everyone else's document carries the cards' frames (`placeCardFramesHtml`: each card's head and chip, no data, no
 * read), and the page's one script asks the cards whole from `GET /fragment/place-cards` when the block comes into
 * view, as the fuel card asks its prices (`lib/place-fuel.ts`):
 *
 *  - its path is under `/fragment/`, disallowed in every robots.txt group;
 *  - every answer carries `Cache-Control: private, no-store` and the full `X-Robots-Tag` (`FUEL_FRAGMENT_HEADERS`);
 *  - the D4 gate (`personAsks(req, "fragment")`): a crawler, a declared automation agent, a HEAD, a prefetch or a
 *    prerender gets the error sentence (`areaError`) and the API is asked nothing; a browser that sends no
 *    `Sec-Fetch-*` header at all (Safari before 16.4) passes it only with the signed query below
 *    (`asksWithoutFetchMetadata`), a present but wrong header never;
 *  - one request for the whole set (the bundle, or the single reads where `WEB_PLACE_CARDS_BUNDLE` is 0), rendered by
 *    the same `placeCardsArea` the page used, so the cards look as they did.
 *
 * The fragment answers only for a query a page issued (viafrei-web#287): the frames' query carries an expiry and a
 * signature over its values (`lib/fragment-token.ts`; the language, the kind, the point, the label, the own object and
 * the charging filter), made with a key only the server holds. A person's request whose signature is missing, changed
 * or expired is a 403 and reads nothing, so the points the cards are read at are the points of the site's own pages.
 * The object pages are `no-store` and no copy of a frames document is kept anywhere (`lib/page-held.ts` holds only a
 * verified crawler's document, which carries the cards), so a signature is as old as the open tab. A tab older than
 * the lifetime (`WEB_FRAGMENT_TOKEN_LIFETIME_S`, six hours) gets the 403; its script then reads the page's own
 * address once, takes the new query from its frames and asks again. The visitor sees the loading sentence and then
 * the cards, with no reload; a second refusal, or a page that cannot be read, leaves the error sentence, for good.
 *
 * Answers: 200 with the cards (or the sentence for a request that is not a person's view); 404 for a malformed query;
 * 403, empty, for a person's query no page signed (one log line, `fragment_refused`, with the reason and never the
 * query); the request ends inside its one deadline (`cardsLaterRender`), a card not ready in it as its own error line
 * among the others in the 200; 503, empty, when no card answered (logged as every page's 5xx is, `route_5xx`; the script asks again after `RETRY_WAITS_MS`, then says the error
 * sentence).
 */
import { isLang } from "../i18n/index.js";
import type { Lang } from "../site/pages.js";
import { isEnergySlug } from "../site/energy.js";
import { isStationSlug } from "../site/stations.js";
import type { ApiCache, TellDeadline } from "../api/cache.js";
import { cardsCut, PLACE_CARDS_DEADLINE } from "../api/place-cards.js";
import { withDeadline } from "./fill.js";
import { AGENT_CLASS_HEADER, currentAgentClass } from "./agent-class.js";
import { approvedAgentAsks, asksWithoutFetchMetadata, personAsks } from "./fuel-refresh.js";
import { fuelAnswer } from "./fuel-fragment.js";
import { areaError, type ObjectArea } from "./object-area.js";
import { RETRY_WAITS_MS } from "./fragment-retry.js";
import { FRAGMENT_EXPIRES_PARAM, FRAGMENT_SIGNATURE_PARAM, fragmentExpiry, fragmentKeys, signFragment, verifyFragment, type FragmentKeys, type FragmentVerdict } from "./fragment-token.js";
import { logLine } from "./log.js";
import { scriptLiteral } from "./script-literal.js";
import { readSetting, SETTINGS } from "./settings.js";
import { withRefreshHooks } from "./card-hooks.js";
import { chargingFilterOf } from "../blocks/charging-filter-bar.js";
import { gemeindeOfPoint } from "../blocks/place-fuel.js";
import { PLACE_CARDS_BUNDLE, townCardsOn, placeCardFramesHtml, placeCardsArea, readObjectCardsBundle, STATION_CARDS_OPEN, type PlaceCardReads, type PointGemeinde } from "../blocks/place-cards.js";

/** The fragment's path on this origin. */
export const PLACE_CARDS_LATER_PATH = "/fragment/place-cards";

/** The object pages whose around block can be read later, each with its own options of `placeCardsArea`. */
export const CARDS_LATER_KINDS = ["charging", "fuel", "station", "exit"] as const;
export type CardsLaterKind = (typeof CARDS_LATER_KINDS)[number];

/** What the fragment needs to render an object's area as its page did. */
export type CardsLaterAsk = {
  readonly lang: Lang;
  readonly kind: CardsLaterKind;
  /** The object's point, "lat,lon". */
  readonly at: string;
  /** The block's heading name (`areaLabelOf`, the station's or the exit's name). */
  readonly label: string;
  /** The page's own object: a charging site's or a station's slug (left out of, or marked in, its cards). */
  readonly own?: string;
  /** A station page's charging filter (`ev_*` of its address), as a query string. */
  readonly ev?: string;
};

/** The most characters of a label the fragment takes (an exit's or a station's name, an address line). */
const LABEL_MAX = SETTINGS.placeCardsLaterLabelMax;
/** The most characters of the forwarded charging filter. */
const EV_MAX = SETTINGS.placeCardsLaterEvMax;
/** The most decimal places of the fragment's point (the pages send five): a longer coordinate is rounded to it. */
const AT_DECIMALS = SETTINGS.placeCardsLaterAtDecimals;
const roundedAt = (at: string): string => at.split(",").map((x) => ((x.split(".")[1] ?? "").length > AT_DECIMALS ? Number(x).toFixed(AT_DECIMALS) : x)).join(",");
const POINT = /^-?\d{1,2}(?:\.\d{1,6})?,-?\d{1,3}(?:\.\d{1,6})?$/u;

/**
 * Whether this request's document leaves its cards to the browser: everyone but a verified search engine or AI
 * assistant. Read per request (`readSetting`), so the switch is the process environment's at that moment. Without a
 * signing key (`WEB_FRAGMENT_KEY`; the server does not start so, `requireFragmentKeys`) no query could be signed and
 * the fragment would refuse every frame, so the document reads its cards itself.
 */
export const cardsLater = (): boolean => readSetting("placeCardsLater", process.env) === 1 && currentAgentClass() !== "search" && fragmentKeys() !== undefined;

/** The signatures' scope: this fragment's, so no other fragment's signature opens it. */
const SIGNED_SCOPE = "place-cards";
/** The values a signature covers, as the query carries them (an absent one is empty), in this order. */
const signedValues = (v: { readonly lang: string; readonly kind: string; readonly at: string; readonly label: string; readonly own?: string | undefined; readonly ev?: string | undefined }): readonly string[] => [v.lang, v.kind, v.at, v.label, v.own ?? "", v.ev ?? ""];
/** What a test names instead of the process's keys and clock. */
export type CardsLaterSigning = { readonly keys?: FragmentKeys | undefined; readonly nowMs?: number };

/** The fragment's query for `a`. */
export function cardsLaterQuery(a: CardsLaterAsk): string {
  const p = new URLSearchParams({ lang: a.lang, kind: a.kind, at: a.at, label: a.label });
  if (a.own !== undefined && a.own !== "") p.set("own", a.own);
  if (a.ev !== undefined && a.ev !== "") p.set("ev", a.ev);
  return p.toString();
}

/**
 * The fragment's query for `a` as a page issues it: `cardsLaterQuery` with the expiry (`x`) and the signature (`s`)
 * over its values. Throws without a key: a page asks `cardsLater()` first, which is false then.
 */
export function cardsLaterSignedQuery(a: CardsLaterAsk, o: CardsLaterSigning = {}): string {
  const keys = "keys" in o ? o.keys : fragmentKeys();
  if (keys === undefined) throw new Error("no key to sign the cards' query with");
  const expires = fragmentExpiry(o.nowMs ?? Date.now());
  const p = new URLSearchParams(cardsLaterQuery(a));
  p.set(FRAGMENT_EXPIRES_PARAM, String(expires));
  p.set(FRAGMENT_SIGNATURE_PARAM, signFragment(keys.current, SIGNED_SCOPE, signedValues(a), expires));
  return p.toString();
}

/** Whether a page signed this address's query: its values as they arrived, its expiry and its signature. */
export function cardsLaterSigned(url: URL, o: CardsLaterSigning = {}): FragmentVerdict {
  const q = url.searchParams;
  const values = signedValues({ lang: q.get("lang") ?? "", kind: q.get("kind") ?? "", at: q.get("at") ?? "", label: q.get("label") ?? "", own: q.get("own") ?? "", ev: q.get("ev") ?? "" });
  return verifyFragment({ keys: "keys" in o ? o.keys : fragmentKeys(), scope: SIGNED_SCOPE, values, expires: q.get(FRAGMENT_EXPIRES_PARAM), signature: q.get(FRAGMENT_SIGNATURE_PARAM), nowMs: o.nowMs ?? Date.now() });
}

/** The ask of a fragment's address, by its shape; null for anything malformed. */
export function cardsLaterAskOf(url: URL): CardsLaterAsk | null {
  const q = url.searchParams;
  const lang = q.get("lang") ?? "";
  const kind = q.get("kind") ?? "";
  const at = q.get("at") ?? "";
  const label = (q.get("label") ?? "").trim();
  const own = q.get("own") ?? "";
  const ev = q.get("ev") ?? "";
  if (!isLang(lang) || !(CARDS_LATER_KINDS as readonly string[]).includes(kind) || !POINT.test(at) || label === "" || [...label].length > LABEL_MAX || ev.length > EV_MAX) return null;
  const k = kind as CardsLaterKind;
  if (own !== "" && !(k === "charging" ? isEnergySlug(own) : k === "station" ? isStationSlug(own) : false)) return null;
  return { lang, kind: k, at: roundedAt(at), label, ...(own === "" ? {} : { own }), ...(ev === "" || k !== "station" ? {} : { ev }) };
}

/** The document's around block when its cards are left to the browser: their frames, no read but the point's Gemeinde the page already holds. */
export async function cardsLaterArea(a: CardsLaterAsk, place: Promise<PointGemeinde | null> | PointGemeinde | null, signing: CardsLaterSigning = {}): Promise<ObjectArea> {
  const g = await Promise.resolve(place).catch(() => null);
  return { kind: "ok", html: placeCardFramesHtml(a.lang, cardsLaterSignedQuery(a, signing), { label: a.label, ...(g === null ? {} : { pageSlug: g.slug, ...(townCardsOn() ? { town: g.label } : {}) }) }) };
}

/** How long the point's Gemeinde may keep the cards waiting. */
const PLACE_WAIT_MS = SETTINGS.placeCardsLaterPlaceMs;
/** The part of the bundled call kept for the answer's way back. */
const ANSWER_RETURN_MS = SETTINGS.placeCardsLaterReturnMs;
/** The bundled call tells the API what is left of this request, so it answers in time with the cards that are ready. */
const TELL: TellDeadline = { ...PLACE_CARDS_DEADLINE, returnMs: ANSWER_RETURN_MS, cut: cardsCut };
/** How many of these requests at once ask their reads with the pages' own (`WEB_PLACE_CARDS_LATER_FIRST_MAX`). */
const FIRST_MAX = SETTINGS.placeCardsLaterFirstMax;
/** Those asking so now, in this process. */
let asksFirst = 0;
/** No card answered. */
const NO_READS: PlaceCardReads = { roads: null, weather: null, parking: null, lorry: null, charging: null, nearby: null, stops: null, speed: null };

type RenderOptions = { readonly timeoutMs: number; readonly cardsBundle?: boolean; readonly now?: () => Date };

/**
 * The area of `a` as its page renders it for a verified crawler: the point's Gemeinde, the bundle (or the single reads),
 * the page's own options. The cards are this request's whole answer, so its two reads (the point's Gemeinde and the
 * bundle) are its own: they start with the pages' own reads, in their order of arrival, and not behind every page's
 * cards. Prod 2026-12-23, 05:41 to 06:05: the bundle waited 929 ms at p95 for its permits among the cards of crawled
 * pages, a page's own read 72 ms, and 10 of 201 requests ended at their two seconds without a card.
 * Bounded: at most `WEB_PLACE_CARDS_LATER_FIRST_MAX` requests at once start so, each one more asks as a page's card does,
 * so a burst of them never stands before the crawled pages.
 */
export async function cardsLaterRender(cache: ApiCache, a: CardsLaterAsk, o: RenderOptions): Promise<ObjectArea> {
  if (asksFirst >= FIRST_MAX) return renderCards(cache, a, o, {});
  asksFirst++;
  try {
    return await renderCards(cache, a, o, { first: true });
  } finally {
    asksFirst--;
  }
}

async function renderCards(cache: ApiCache, a: CardsLaterAsk, o: RenderOptions, lane: { readonly first?: true }): Promise<ObjectArea> {
  // one deadline over all of it: the point's Gemeinde, the wait for the permits, the call, the stops' links
  const endsAt = Date.now() + o.timeoutMs;
  const left = (): number => Math.max(1, endsAt - Date.now());
  const place = withDeadline(gemeindeOfPoint(cache, a.lang, a.at, { timeoutMs: o.timeoutMs, nearest: true, ...lane }), Math.min(PLACE_WAIT_MS, o.timeoutMs), null);
  const bundled = (g: PointGemeinde | null): Promise<PlaceCardReads> => readObjectCardsBundle(cache, a.lang, a.at, { timeoutMs: left(), tell: TELL, ...lane, ...(g === null ? {} : { placeId: g.slug, town: g.label }) });
  // a bundle another request runs (joined) may end after this deadline: this one is then no card, asked again
  const reads = (o.cardsBundle ?? PLACE_CARDS_BUNDLE) ? place.then((g) => withDeadline(bundled(g), left(), NO_READS)) : undefined;
  const own = a.own === undefined ? {} : a.kind === "charging" ? { ownCharging: { slug: a.own } } : a.kind === "station" ? { ownStation: a.own } : {};
  const station = a.kind === "station" ? { open: STATION_CARDS_OPEN, chargingFilter: chargingFilterOf(new URLSearchParams(a.ev ?? "")) } : {};
  const area = await placeCardsArea(cache, a.lang, a.at, a.label, { timeoutMs: o.timeoutMs, endsAt, place, ...own, ...station, ...(reads === undefined ? {} : { reads }), ...(o.now === undefined ? {} : { now: o.now() }) });
  // a station's area refreshes card by card in place, as on its page (`lib/station-page.ts`)
  return area.kind === "ok" && a.kind === "station" && a.own !== undefined ? { kind: "ok", html: withRefreshHooks(a.lang, area.html, { station: a.own, area: true }) } : area;
}

/**
 * `GET /fragment/place-cards`: 404 malformed; the sentence, nothing read, for anything but a person's view; 403,
 * nothing read, for a person's query no page signed; 503 when no card answered; else the cards.
 */
export async function placeCardsLaterRoute(req: Request, cache: ApiCache, o: { readonly timeoutMs: number; readonly cardsBundle?: boolean; readonly now?: () => Date; readonly signing?: CardsLaterSigning }): Promise<Response> {
  if (req.method !== "GET" && req.method !== "HEAD") return fuelAnswer(405, "");
  const a = cardsLaterAskOf(new URL(req.url));
  if (a === null) return fuelAnswer(404, "");
  // as the fuel fragment asks (`fuelStationApiRoute`): no agent class the edge or nginx named, and a person's view
  const asking = { method: req.method, headers: req.headers, url: req.url };
  const unclassed = (req.headers.get(AGENT_CLASS_HEADER) ?? "").trim() === "";
  const person = unclassed && personAsks(asking, "fragment");
  const signed = cardsLaterSigned(new URL(req.url), o.signing);
  // A browser that sends no `Sec-Fetch-*` header at all (Safari before 16.4, the web views of those iOS versions) is a
  // person's view only WITH the query a page signed: the signature is what a client that never loaded the page cannot
  // bring. Without it such a request keeps the sentence, as before (no 403, no line: it is any plain client's shape).
  const unmarked = unclassed && !person && asksWithoutFetchMetadata(asking) && signed === "ok";
  // a search engine's or an AI assistant's renderer that got the frames document (no layer proved it), and Lighthouse: the
  // cards, with the query the page signed, as a person's script gets them; without it the sentence, as before (no 403)
  const approved = !person && signed === "ok" && approvedAgentAsks(asking);
  if (!person && !unmarked && !approved) return fuelAnswer(200, areaError(a.lang));
  // viafrei-web#287: only a query a page of this site signed is read; the line ends with the reason (a closed word,
  // `FRAGMENT_REFUSALS`) and never carries the query
  if (signed !== "ok") {
    logLine(40, { kind: "fragment_refused", key: PLACE_CARDS_LATER_PATH, status: 403 }, `a card query that no page signed was refused: ${signed}`);
    return fuelAnswer(403, "");
  }
  const area = await cardsLaterRender(cache, a, o);
  return area.kind === "ok" ? fuelAnswer(200, area.html) : fuelAnswer(503, "");
}

/** The section the fragment answers with: the cards (`place`) or the error sentence (`place is-error`). */
const ANSWER_SHAPE = '^<section class="place(?: is-error)?" id="place-cards"';
/** The frames' query in a document (`placeCardFramesHtml`), as the page's script finds a new one in its own page. */
const FRAMES_ASK = '<section class="place place--later" id="place-cards"[^>]*\\bdata-vf-cards="([^"]+)"';
/** The characters of a frames' query (`URLSearchParams`' own, and a signature's). */
const ASK_SHAPE = "^[A-Za-z0-9=&_.%+*-]+$";

/**
 * The page's script: each later block (`section[data-vf-cards]`) asks its cards when it comes into view — never while
 * the page is hidden or prerendering — and is replaced by the answer whole, the cards the topic choice hid in the frame hidden again (`vf:swapped`, then `vf:loaded` for the refresh timers and the station tabs; so the fuel prices, the SID
 * click and the desk take the new cards). A 5xx or no answer is asked again after each of `RETRY_WAITS_MS`; a 4xx or
 * the waits spent leave the error sentence the frame carries. A 403 is a query whose signature has expired in a tab
 * left open (viafrei-web#287): ONCE per block the script reads the page's own address, takes the frames' query from
 * that document and asks the cards with it; nothing is reloaded, and a second 403, the same query again, or a page
 * that does not answer with frames leaves the error sentence.
 */
export function placeCardsLaterScript(): string {
  const visible = `document.hidden!==true&&document.prerendering!==true`;
  return (
    `(()=>{const W=${JSON.stringify(RETRY_WAITS_MS)},P=${scriptLiteral(PLACE_CARDS_LATER_PATH)},S=new RegExp(${scriptLiteral(ANSWER_SHAPE)}),F=new RegExp(${scriptLiteral(FRAMES_ASK)}),Q=new RegExp(${scriptLiteral(ASK_SHAPE)});` +
    `const shown=()=>${visible}?Promise.resolve():new Promise(r=>{const v=()=>{if(${visible}){document.removeEventListener("visibilitychange",v);document.removeEventListener("prerenderingchange",v);r()}};document.addEventListener("visibilitychange",v);document.addEventListener("prerenderingchange",v)});` +
    `const say=(s,l)=>{for(const p of s.querySelectorAll(".pcard__laterjs"))p.hidden=true;for(const p of s.querySelectorAll(".pcard__laterloading"))p.hidden=!l;for(const p of s.querySelectorAll(".pcard__latererror"))p.hidden=l};` +
    `const renew=async q=>{try{const r=await fetch(location.pathname+location.search,{credentials:"same-origin",headers:{accept:"text/html"}});if(r.status!==200)return null;const m=F.exec(await r.text()),n=m?m[1].replace(/&amp;/g,"&"):"";return n!==q&&Q.test(n)?n:null}catch(x){return null}};` +
    `const ask=async(s,q,i,f)=>{let r=null;try{r=await fetch(P+"?"+q,{credentials:"same-origin",headers:{accept:"text/html"}})}catch(x){r=null}if(!s.isConnected)return;` +
    `if(r&&r.status===200){const t=await r.text();if(!S.test(t)||/<script|javascript:/i.test(t)){say(s,false);return}if(!s.isConnected)return;const h=[...s.querySelectorAll("article.pcard[hidden]")].map(e=>e.id),p=s.parentNode;s.outerHTML=t;const n=p?p.querySelector("#place-cards"):null;if(n)for(const id of h){const e=n.querySelector("#"+id);if(e)e.hidden=true}try{document.dispatchEvent(new CustomEvent("vf:swapped"));document.dispatchEvent(new CustomEvent("vf:loaded"))}catch(x){}return}` +
    `if(r&&r.status===403&&!f){const n=await renew(q);if(!s.isConnected)return;if(n){ask(s,n,0,true);return}say(s,false);return}` +
    `if((r&&r.status<500)||i>=W.length){say(s,false);return}setTimeout(()=>{ask(s,q,i+1,f)},W[i])};` +
    `const one=s=>{const q=s.getAttribute("data-vf-cards")||"";if(!Q.test(q))return;const go=async()=>{await shown();say(s,true);ask(s,q,0,false)};if(typeof IntersectionObserver!=="function"){go();return}const v=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){v.disconnect();go()}});v.observe(s)};` +
    `for(const s of document.querySelectorAll("section[data-vf-cards]"))one(s)})();`
  );
}
