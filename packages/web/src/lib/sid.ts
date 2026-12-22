/**
 * #707: the SID clickwrap on the site (data-steward draft 707 § B.2, owner-approved 2026-10-26), on viafrei-api
 * (row #32 of the move off the digest).
 *
 * Where a Toll Collect SID truck-parking figure would appear (the lorry card of a place, the parking card of a
 * motorway), viafrei-api withholds it (`termsRequired` on the row, the terms' text in the answer's meta, `terms`) and the
 * card carries a gate (`.sid-gate`, `sidGateHtml`, `sidRoadGateHtml`): the button, the acceptance sentence with the link
 * to `/terms#sid`, where the card was read (a place card's point, a motorway card's road) and the withheld sites' ids.
 * No figure is in the HTML. The figures are fetched only by the click:
 *
 *  - the script below shows the button (it is `hidden` without script: nothing can be clicked, so nothing is loaded),
 *    and on a click POSTs `{ at | road, ids, lang, accept }` to `/fragment/sid`, with a 2 s deadline (the owner's two-second
 *    ceiling: a slow, failed or refused answer leaves the card as it was, with no error text, and the button can be
 *    clicked again, #54 AC4);
 *  - `/fragment/sid` reads `/v1/parking-options` at that point, or `/v1/motorways/{road}/parking-options` (the read the
 *    motorway card was written from, `listMotorwayParking`), with `accept_terms` (the click's token, as the meta's `terms`
 *    names it) and answers the figures of the asked sites, the terms' note (section 2 e, verbatim, #54 AC3) and their
 *    source lines; with no figure it answers an empty block, nothing shown (#54 AC6). Without the token it
 *    refuses with a 403 before the API is asked. A read with `accept_terms` is the visitor's own: the API cache never
 *    keeps it (`CONSENT_PARAM`).
 *
 * The acceptance is remembered in the visitor's own browser (owner 2026-12-22, in place of the per-view rule of
 * 2026-11-16): the click writes ONE `localStorage` entry (`SID_STORE_KEY`: the accepted token and the time; never a
 * cookie, never sent by itself), and on a later view of any page with a gate the script, finding the entry for the
 * gate's own token, takes the question out of the card and asks for the figures by itself, with the stored token.
 * Another token (a later version of section 2), no entry or a storage that refuses asks as before; "forget my
 * acceptance" beside the figures clears the entry and brings the question back. The server's check is unchanged: no
 * figure without the token in the request. Nothing about the request is logged by this process. The token is
 * versioned with section 2 of the terms (viafrei-api's meta `terms` `accept`; `test/sid.test.ts` holds the two equal).
 */
import { esc } from "@viafrei/design";
import { isLang } from "../i18n/index.js";
import { INLINE_SCRIPTS } from "./inline-scripts.js";
import { SETTINGS } from "./settings.js";
import type { ApiCache } from "../api/cache.js";
import type { Lang } from "../site/pages.js";
import { berlinWhen, contextOf, creditsOf, readBlock, type BlockRead } from "../blocks/common.js";
import { BLOCKS_COPY, fill } from "../blocks/copy.js";
import { lorryReportRow, PLACE_RINGS_M } from "../blocks/place-cards.js";
import { cappedBody } from "./capped-body.js";
import { SITE_ORIGIN } from "../site/endpoints.js";
import { TERMS } from "../site/terms.js";

/** The public route. */
export const SID_ROUTE = "/fragment/sid";
/** The click's token: section 2 of the terms, version 1 (the `accept` of each of viafrei-api's meta `terms`). */
export const SID_ACCEPT = "sid-terms-1";
/**
 * The one `localStorage` entry the click script writes, and only on the visitor's click: `{ accept, at }`, the token
 * accepted and when (ISO, UTC). It is read back as the token alone, and only a token equal to the gate's own counts.
 */
export const SID_STORE_KEY = "viafrei.sid.terms";
/** The visitor waits at most this long (owner 2026-10-26, the two-second ceiling). */
export const SID_DEADLINE_MS = SETTINGS.sidDeadlineMs;
/** At most this many sites behind one gate (the digest's `SID_MAX_IDS`). */
export const SID_MAX_IDS = SETTINGS.sidMaxIds;

/** Every answer: one person's click, never cached, never indexed. */
export const SID_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

const ID_SOURCE = "[A-Za-z0-9][A-Za-z0-9:_.-]{0,63}";
const ID = new RegExp(`^${ID_SOURCE}$`, "u");
const IDS = new RegExp(`^${ID_SOURCE}(?:,${ID_SOURCE}){0,${String(SID_MAX_IDS - 1)}}$`, "u");
/** A point as the card writes it: `lat,lon`, at most six decimals. */
const AT = /^-?\d{1,2}(?:\.\d{1,6})?,-?\d{1,3}(?:\.\d{1,6})?$/u;
/** A motorway as the page names it (`A7`, `A100`): the API's `road`, canonical. */
const ROAD = /^A[1-9][0-9]{0,2}$/u;
const MAX_BODY = SETTINGS.sidMaxBodyBytes;

/** The terms page at section 2, in the page's language (German binding at the root, #707). */
export const sidTermsPath = (lang: Lang): string => (lang === "de" ? "/terms#sid" : `/${lang}/terms#sid`);

/** `{terms}` filled with the link, everything else escaped. */
function withTerms(lang: Lang, template: string): string {
  const [a, b] = template.split("{terms}");
  return `${esc(a ?? "")}<a href="${esc(sidTermsPath(lang))}">${esc(BLOCKS_COPY[lang].sid.terms)}</a>${esc(b ?? "")}`;
}

/** Where the withheld sites were read: a place card's point (`lat,lon`) or a motorway card's road. */
type Where = { readonly at: string } | { readonly road: string };

/**
 * The block before the click (the digest's `sidGateHtml`), for the withheld sites read at `at` ("" when none): the
 * heading, the hidden button, the acceptance sentence, the no-script line and the output the click fills.
 */
export function sidGateHtml(lang: Lang, at: string, ids: readonly string[]): string {
  return gateHtml(lang, { at }, ids);
}

/** The same block under a motorway's parking card (today's digest gate under the listed ITP lorry parks), read by road. */
export function sidRoadGateHtml(lang: Lang, road: string, ids: readonly string[]): string {
  return gateHtml(lang, { road }, ids);
}

function gateHtml(lang: Lang, where: Where, ids: readonly string[]): string {
  const list = [...new Set(ids)].filter((x) => ID.test(x)).slice(0, SID_MAX_IDS);
  const attr = "at" in where ? (AT.test(where.at) ? `data-sid-at="${esc(where.at)}"` : null) : ROAD.test(where.road) ? `data-sid-road="${esc(where.road)}"` : null;
  if (list.length === 0 || attr === null) return "";
  const c = BLOCKS_COPY[lang].sid;
  return (
    `<div class="sid-gate" ${attr} data-sid-ids="${esc(list.join(","))}" data-sid-lang="${esc(lang)}" data-sid-accept="${esc(SID_ACCEPT)}">` +
    `<p class="pcard__note"><strong>${esc(c.head)}</strong></p>` +
    `<p class="sid-gate__accept"><button type="button" class="sid-gate__btn" hidden>${esc(c.button)}</button> <span class="sid-gate__q">${withTerms(lang, c.accept)} ${esc(c.remember)}</span></p>` +
    `<noscript><p class="pcard__note">${esc(c.noScript)}</p></noscript>` +
    `<div class="sid-gate__out" aria-live="polite" data-sid-loading="${esc(c.loading)}" data-sid-unread="${esc(c.unread)}"></div>` +
    `<p class="sid-gate__kept" hidden><a href="${esc(sidTermsPath(lang))}">${esc(c.terms)}</a> · <button type="button" class="sid-gate__forget">${esc(c.forget)}</button></p>` +
    `</div>`
  );
}

type Fields = { readonly where: Where; readonly ids: readonly string[]; readonly lang: Lang; readonly accept: unknown };

/** The request's fields, or null when one is missing or malformed. The token is checked apart (403, not 400). */
async function fieldsOf(req: Request): Promise<Fields | null> {
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return null;
  // read to the cap and no further (`capped-body.ts`): a larger body is never held whole
  const read = await cappedBody(req, MAX_BODY);
  if (read.kind !== "ok") return null;
  try {
    const v: unknown = JSON.parse(read.text);
    if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
    const b = v as Record<string, unknown>;
    const { at, road, ids, lang } = b;
    if (typeof ids !== "string" || !IDS.test(ids) || typeof lang !== "string" || !isLang(lang)) return null;
    // exactly one of the two: the point a place card was read at, or the road a motorway card was read for
    const atGiven = at !== undefined && at !== null;
    if (atGiven === (road !== undefined && road !== null)) return null;
    if (atGiven) return typeof at === "string" && AT.test(at) ? { where: { at }, ids: ids.split(","), lang, accept: b["accept"] } : null;
    return typeof road === "string" && ROAD.test(road) ? { where: { road }, ids: ids.split(","), lang, accept: b["accept"] } : null;
  } catch {
    return null;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A reading that says something: a free count, a percentage or a state (an empty reading is no figure, never a zero). */
const hasFigure = (o: unknown): boolean => isObj(o) && ((typeof o["free"] === "number" && Number.isFinite(o["free"])) || (typeof o["percent"] === "number" && Number.isFinite(o["percent"])) || (typeof o["state"] === "string" && o["state"] !== ""));

/**
 * The condition note beside the figures, verbatim as the data steward's ruling on #54 words it (the source register's
 * `toll_collect_sid` condition note: de and en as written there; the other languages its translation, the source named
 * as in German, section 2 and the link kept). Its `{url}` is the terms' section 2, written out and linked.
 */
export function sidNoteHtml(lang: Lang): string {
  const [a, b] = BLOCKS_COPY[lang].sid.notice.split("{url}");
  const path = sidTermsPath(lang);
  return `${esc(a ?? "")}<a href="${esc(path)}">${esc(SITE_ORIGIN + path)}</a>${esc(b ?? "")}`;
}

/**
 * The licence notice that stands with every figure (owner 2026-12-22: a returning visitor no longer sees the question,
 * so the figures say under which terms they show): that the visitor accepted the terms' section 2, linked (the
 * question's own link and words for the terms), and the purpose the terms give the figures, which is section 2 a)
 * itself as the terms page publishes it (`TERMS[lang].items[0]`: its label and its text, no second wording).
 */
export function sidPurposeHtml(lang: Lang): string {
  const [label, purpose] = TERMS[lang].items[0] ?? ["", ""];
  return `<p class="pcard__note sid-notice">${withTerms(lang, BLOCKS_COPY[lang].sid.accepted)} <strong>${esc(label)}</strong> ${esc(purpose)}</p>`;
}

/** A row's reading time (the data steward's ruling on #54: the figures are a 5-minute snapshot, so their time shows). */
function readingAt(lang: Lang, occ: unknown, now: Date): string {
  const at = isObj(occ) && typeof occ["observedAt"] === "string" ? new Date(occ["observedAt"]) : null;
  if (at === null || Number.isNaN(at.getTime())) return "";
  return ` · <time datetime="${esc(at.toISOString())}">${esc(fill(BLOCKS_COPY[lang].mw.page.stand, { t: berlinWhen(lang, at, now) }))}</time>`;
}

/**
 * The fragment after the click: the asked sites' figures, each with its reading time, the ruling's condition note verbatim with the link to section 2, the
 * licence notice (`sidPurposeHtml`: no figure is written without the two), their source lines. No figure: an empty block, nothing shown (no zero, no line saying so: #54 AC6).
 */
export function sidFiguresHtml(lang: Lang, rows: readonly Readonly<Record<string, unknown>>[], credits: string, now: Date = new Date(), purpose: readonly string[] = []): string {
  const lines = rows.filter((x) => hasFigure(x["occupancy"])).map((x) => lorryReportRow(lang, x).replace(/<\/li>$/u, `${readingAt(lang, x["occupancy"], now)}</li>`));
  if (lines.length === 0) return `<div class="sid-figures"></div>`;
  // viafrei-api #111 K5 B5: the provider's purpose note as the API delivers it (German on a German page, English on
  // every other, so it is marked with its own language there); one the credit lines already carry is not said twice
  const noteLang = lang === "de" ? "" : ` lang="en"`;
  const notes = [...new Set(purpose)].filter((n) => n.trim() !== "" && !credits.includes(esc(n))).map((n) => `<p class="pcard__note"${noteLang}>${esc(n)}</p>`).join("");
  return `<div class="sid-figures"><ul class="pcard__list">${lines.join("")}</ul><p class="tile__licence">${sidNoteHtml(lang)}</p>${sidPurposeHtml(lang)}${notes}${credits}</div>`;
}

/** The purpose notes the answer states for the families of `rows` (`meta.notesByFamily`, verbatim); none from an API that states none. */
function purposeNotesOf(r: BlockRead, rows: readonly Readonly<Record<string, unknown>>[]): string[] {
  const also = (x: Readonly<Record<string, unknown>>): readonly unknown[] => (Array.isArray(x["alsoSourceFamilies"]) ? (x["alsoSourceFamilies"] as readonly unknown[]) : []);
  const families = new Set(rows.flatMap((x): unknown[] => [x["sourceFamily"], ...also(x)]).filter((f): f is string => typeof f === "string"));
  return [...families].flatMap((f) => r.meta.notesByFamily[f]?.purpose ?? []);
}

export type SidOptions = { readonly cache: ApiCache; readonly timeoutMs: number };

/**
 * POST `/fragment/sid`: 403 without the click's token (the API is not asked), 400 for a malformed request, the
 * figures block on 200, 502 when the read fails or is refused (past the deadline too).
 */
export async function sidRoute(req: Request, o: SidOptions): Promise<Response> {
  const refuse = (status: number, extra: Record<string, string> = {}): Response => new Response("", { status, headers: { ...SID_HEADERS, ...extra } });
  if (req.method !== "POST") return refuse(405, { allow: "POST" });
  const f = await fieldsOf(req);
  if (f === null) return refuse(400);
  if (f.accept !== SID_ACCEPT) return refuse(403);
  const t = { timeoutMs: Math.min(o.timeoutMs, SID_DEADLINE_MS) };
  const r =
    "at" in f.where
      ? await readBlock(o.cache, f.lang, "/v1/parking-options", { at: f.where.at, radius_m: PLACE_RINGS_M.lorry, limit: SID_MAX_IDS, kind: "truck", accept_terms: SID_ACCEPT }, t)
      : await readBlock(o.cache, f.lang, "/v1/motorways/{road}/parking-options", { road: f.where.road, accept_terms: SID_ACCEPT }, t);
  if (r === null || !Array.isArray(r.data)) return refuse(502);
  const asked = new Set(f.ids);
  const rows = r.data.filter(isObj).filter((x) => asked.has(String(x["id"])) && x["termsRequired"] !== true);
  const families = new Set(rows.map((x) => x["sourceFamily"]));
  const credits = creditsOf(contextOf(f.lang, r), r.meta.attribution.filter((a) => families.has(a.family)));
  return new Response(sidFiguresHtml(f.lang, rows, credits, new Date(), purposeNotesOf(r, rows)), { status: 200, headers: { ...SID_HEADERS } });
}

/**
 * The script's storage, apart so that it is tested alone (`test/sid-store.test.ts`): `kept()` is the stored token or
 * null (no entry, another shape, a storage that throws), `keep(accept)` writes the entry and says whether it stands,
 * `drop()` removes it. Every call is guarded: a browser that refuses storage leaves the card asking on every view.
 */
export const SID_STORE_JS = `var KEY = ${JSON.stringify(SID_STORE_KEY)};
function kept() {
  try {
    var v = JSON.parse(window.localStorage.getItem(KEY) || "null");
    return v && typeof v.accept === "string" && v.accept !== "" ? v.accept : null;
  } catch (e) { return null; }
}
function keep(accept) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ accept: accept, at: new Date().toISOString() }));
    return kept() === accept;
  } catch (e) { return false; }
}
function drop() {
  try { window.localStorage.removeItem(KEY); } catch (e) { /* storage blocked: nothing was kept */ }
}`;

/**
 * The click script. Shows every gate's button (also in cards swapped in later: the island, the motorway filter and
 * the pager announce `vf:loaded`), and on a click fetches the figures into the gate's output and remembers the
 * acceptance (`SID_STORE_JS`). A gate whose token is the remembered one is never asked: its question is taken out of
 * the card and the figures are fetched with the stored token, once per gate and view, as soon as the gate is on a
 * page a person sees (a prerendered page waits for its activation). A failed read of that kind leaves the button,
 * to try again, without the question, and under it the terms' link and "forget" (the gate's `.sid-gate__kept`, which
 * also stands under the figures). "Forget" drops the entry and puts every gate of the page back.
 */
export const SID_JS = `${SID_STORE_JS}
function gates() { return Array.prototype.slice.call(document.querySelectorAll(".sid-gate")); }
function part(g, sel) { return g.querySelector(sel); }
// the question (the acceptance sentence) out of the card, or back in beside the button
function question(g, show) {
  var p = part(g, ".sid-gate__accept");
  var q = part(g, ".sid-gate__q");
  if (!show && q) { g.sidQ = q; q.parentNode.removeChild(q); }
  if (show && !q && g.sidQ && p) { p.appendChild(g.sidQ); g.sidQ = null; }
}
function forgetShown(g, show) {
  var k = part(g, ".sid-gate__kept");
  if (k) k.hidden = !show;
}
function load(g, accept, auto) {
  var b = part(g, ".sid-gate__btn");
  var out = part(g, ".sid-gate__out");
  if (!b || !out || g.getAttribute("aria-busy") === "true") return;
  g.setAttribute("aria-busy", "true");
  b.disabled = true;
  out.textContent = out.getAttribute("data-sid-loading") || "";
  var ctl = typeof AbortController === "function" ? new AbortController() : null;
  var timer = ctl ? setTimeout(function () { ctl.abort(); }, ${String(SID_DEADLINE_MS)}) : 0;
  var body = JSON.stringify({ at: g.getAttribute("data-sid-at"), road: g.getAttribute("data-sid-road"), ids: g.getAttribute("data-sid-ids"), lang: g.getAttribute("data-sid-lang"), accept: accept });
  fetch("${SID_ROUTE}", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: body, signal: ctl ? ctl.signal : undefined }).then(function (r) {
    if (r.status !== 200) throw new Error(String(r.status));
    return r.text();
  }).then(function (html) {
    clearTimeout(timer);
    var t = document.createElement("template");
    t.innerHTML = html;
    var f = t.content.firstElementChild;
    if (!f || f.className !== "sid-figures") throw new Error("shape");
    // no figure without its licence notice: a block that lists one and lacks the notice is not shown
    if (f.querySelector("li") && !f.querySelector(".sid-notice")) throw new Error("notice");
    out.textContent = "";
    out.appendChild(f);
    b.hidden = true;
    g.setAttribute("data-sid-shown", "");
    g.removeAttribute("aria-busy");
    // the click is the acceptance: remembered now, and the page's other gates follow it
    var held = auto || keep(accept);
    if (held) { question(g, false); forgetShown(g, true); }
    if (!auto && held) scan();
  }).catch(function (e) {
    clearTimeout(timer);
    // api #111 K2, web #54 criterion 4: a read that failed or ran past its deadline says so in one quiet line of the card,
    // no banner; a refused acceptance (403) says nothing
    out.textContent = e && e.message === "403" ? "" : out.getAttribute("data-sid-unread") || "";
    b.disabled = false;
    b.hidden = false;
    g.removeAttribute("aria-busy");
    // a remembered acceptance whose read failed: the terms' link and the way back stand beside the button
    if (auto) forgetShown(g, true);
  });
}
function reset(g) {
  var b = part(g, ".sid-gate__btn");
  var out = part(g, ".sid-gate__out");
  if (out) out.textContent = "";
  if (b) { b.hidden = false; b.disabled = false; }
  g.removeAttribute("data-sid-shown");
  g.removeAttribute("data-sid-auto");
  forgetShown(g, false);
  question(g, true);
}
function scan() {
  var have = document.prerendering ? null : kept();
  gates().forEach(function (g) {
    var b = part(g, ".sid-gate__btn");
    if (!b || g.hasAttribute("data-sid-shown") || g.getAttribute("aria-busy") === "true") return;
    if (have !== null && have === g.getAttribute("data-sid-accept")) {
      question(g, false);
      if (g.hasAttribute("data-sid-auto")) { b.hidden = false; return; }
      g.setAttribute("data-sid-auto", "");
      load(g, have, true);
      return;
    }
    question(g, true);
    b.hidden = false;
  });
}
document.addEventListener("click", function (e) {
  var x = e.target && e.target.closest ? e.target : null;
  var b = x ? x.closest(".sid-gate__btn") : null;
  var w = x ? x.closest(".sid-gate__forget") : null;
  if (w) { drop(); gates().forEach(reset); return; }
  var g = b ? b.closest(".sid-gate") : null;
  if (!g) return;
  var own = g.getAttribute("data-sid-accept");
  load(g, own, kept() === own);
});
document.addEventListener("vf:loaded", scan);
// 2.4.6: and on the cards a station page puts in place of its loading block
document.addEventListener("vf:swapped", scan);
// a page the browser prepared ahead asks nothing until a person opens it
document.addEventListener("prerenderingchange", scan);
// another tab of this site accepted or forgot: this one follows
window.addEventListener("storage", function (e) {
  if (e.key !== null && e.key !== KEY) return;
  if (kept() === null) gates().forEach(function (g) { if (g.hasAttribute("data-sid-shown") || g.hasAttribute("data-sid-auto")) reset(g); });
  scan();
});
scan();`;

/** The click script for a page that can carry a gate. */
export function sidScript(): string {
  return `(${INLINE_SCRIPTS.sid})();`;
}

/** Whether a fragment carries a gate. */
export const carriesSid = (html: string): boolean => html.includes('class="sid-gate"');
