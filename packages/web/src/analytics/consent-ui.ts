/**
 * The consent dialog with no framework: the bar of a measured page and the privacy-settings dialog of an unmeasured
 * one, in one small module the page loads as its one script file (`components/ConsentHost.astro`). It replaced the
 * Svelte islands (`Consent.svelte`, `ConsentSettings.svelte`, `ConsentPanel.svelte`): the same markup, the same
 * behaviour, the same moment of the page view — the module runs when the document is parsed, as `client:load` did —
 * and no framework runtime on the page.
 * The module is one bundle for both modes, so a page without analytics (the privacy-settings dialog) ships the gtag
 * and Clarity code too, but never runs it: `mountSettings` calls neither, and R4 is held at run time, not by the bundle.
 *
 * The bar — the only code on the site that ever loads gtag.js (#375 A6; GA rules 1, 2, 5; #54). Consent Mode v2,
 * basic: every storage denied by default, nothing fetched from Google until the accept control is clicked, the
 * decision kept under the digest's own key (`viafrei.consent.analytics`, so a visitor who answered on the old page is
 * not asked again), decline remembered and never followed by a request. Both buttons share one style: § 25 TDDDG
 * consent is only consent when refusing is as easy and as visible as agreeing. The accept control takes the focus
 * when the bar opens (owner 2026-10-19: agree is the default action), so Enter agrees — still an act of the visitor,
 * never assumed: nothing is fetched or counted until a button is pressed, and Escape or the equally visible decline
 * control refuses in one step. The dialog is described by its body text (aria-describedby), so a screen reader says
 * the purpose before the focused action (data-steward ruling 2026-10-19).
 *
 * The event name goes through `analytics/events.ts` — never a literal in a gtag call — so the closed event list has
 * one home.
 *
 * #717: the same one consent also starts Microsoft Clarity when a project id is configured (`clarity`): `load()` — the
 * accept click, or a page whose remembered decision is "granted" — and nothing else calls `startClarity`, which runs
 * `Clarity.init` and then the granted consent signal. Before that, and after a decline, nothing of Clarity's is
 * fetched or defined. A decline also expires Clarity's first-party cookies an earlier consent left. `identify`,
 * `setTag` and `event` are never called.
 *
 * #1185 (data-steward ruling 2026-11-04): the decision is read and written through `consent-store.ts` — a refusal
 * stands 180 days, a consent 365 (R1), stored as `decision|YYYY-MM-DD` (R2). The footer's "Privacy settings" link
 * (`data-vf-consent-settings`) opens the same dialog with the current state in one sentence and both buttons (R3); a
 * decline there also withdraws a consent given on this page — the consent signal is set back to denied, no further
 * event is sent, Clarity is told `consent(false)` and the `_ga*`/`_clck`/`_clsk` cookies expire (R4).
 *
 * The settings dialog of a page WITHOUT analytics (R3/R4) — the place, station, search and legal pages, which carry
 * no consent bar (GA rule 6). It never opens by itself and loads NOTHING: "agree" stores the decision and the page
 * stays without gtag and without Clarity (R4). "Decline" stores the refusal and expires the `_ga*`, `_clck` and
 * `_clsk` cookies an earlier consent left. The page's address `#datenschutz-einstellungen` opens it.
 *
 * The dialog (R5, equal buttons): both are `class="btn"` and nothing else — the same computed size, weight, border,
 * colour and focus outline in light and dark. Neither is primary; the order is fixed, decline then accept. There is
 * no "X" that counts as either answer and no second step for refusing; Escape refuses (R1). #1174: `sheet` — the bar
 * a first-time visitor sees with the Google-only text — is a bottom sheet on a phone (the stylesheet); FS10b/FS10c
 * (FS-2026-11-06): its text box grows to the title plus one line whenever the title needs more than the stylesheet's
 * cap, measured again whenever the title's size changes. Nothing is stored or fetched for that (FS10d).
 */
import { CLARITY_GRANTED, clarityStarted, startClarity, withdrawClarity, type ClarityApi } from "./clarity.js";
import { PRIVACY_SETTINGS_ANCHOR, formatDay, isConsentSheet, readStored, standing, stateOf, writeStored, type Decision } from "./consent-store.js";
import { event, isLocationSource, type TrackedEvent } from "./events.js";
import { expireClarityCookies, expireGaCookies } from "./ga-cookies.js";
import { takeLateReload } from "../lib/late-mark.js";
import { CODE_COPY_EVENT, cardMoreEvent, cardRefreshEvent, cleanLocation, clickEvent, copyEvent, devCopyEvent, factsOf, isAutomaticReload, isLang, pageView } from "./listener.js";
import { ENDPOINT_COPY_EVENT } from "../lib/endpoint-copy.js";
import { LATE_SHEET_EVENT } from "../lib/late-sheet.js";

export const GTAG_ORIGIN = "https://www.googletagmanager.com";
/** The element the page renders for the dialog; its `data-config` is a {@link ConsentConfig} as JSON. */
export const CONSENT_HOST = "vf-consent";

/** The dialog's words in the page's language. */
export type ConsentWords = {
  readonly title: string;
  readonly body: string;
  readonly accept: string;
  readonly decline: string;
  readonly more: string;
  readonly privacyHref: string;
  /** R3: the state sentences, `{date}` left to fill. */
  readonly states: { readonly none: string; readonly denied: string; readonly granted: string };
};

/** A measured page's bar (with its tag and, #717, its Clarity id) or an unmeasured page's settings dialog. */
export type ConsentConfig = (ConsentWords & { readonly mode: "bar"; readonly tag: string; readonly clarity?: string }) | (ConsentWords & { readonly mode: "settings" });

/** The page's window with its constructors (`Element`, `Date`, `ResizeObserver`), passed in so a test can stand in for it. */
export type Win = Window & typeof globalThis;

type GtagWindow = Win & { dataLayer?: unknown[]; vfAnalytics?: boolean; vfGtagLoaded?: boolean };

/** The panel on the page: its root, the accept control (for the focus) and how it leaves. */
export type Panel = { readonly root: HTMLElement; readonly accept: HTMLButtonElement; readonly close: () => void };

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, attrs: Readonly<Record<string, string>>, text?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * The dialog's markup, appended to `host`: the title, the state sentence when there is one (R3), the body with the
 * privacy link, then decline and accept.
 */
export function openPanel(win: Win, host: Element, w: ConsentWords, stateText: string | undefined, sheet: boolean, onDecide: (d: Decision) => void): Panel {
  const doc = win.document;
  const root = el(doc, "div", { class: sheet ? "consent consent--sheet" : "consent", role: "dialog", "aria-modal": "false", "aria-labelledby": "vf-consent-title", "aria-describedby": "vf-consent-body" });
  const row = el(doc, "div", { class: "wrap consent__row" });
  const box = el(doc, "div", sheet ? { class: "consent__text", tabindex: "0" } : { class: "consent__text" });
  const head = el(doc, "p", { class: "consent__title", id: "vf-consent-title" }, w.title);
  box.append(head);
  if (stateText !== undefined) box.append(el(doc, "p", { class: "consent__state", id: "vf-consent-current", role: "status" }, stateText));
  const body = el(doc, "p", { class: "consent__body", id: "vf-consent-body" }, `${w.body} `);
  body.append(el(doc, "a", { href: w.privacyHref }, w.more));
  box.append(body);
  const actions = el(doc, "div", { class: "consent__actions" });
  const no = el(doc, "button", { type: "button", class: "btn", "data-vf-consent": "denied" }, w.decline);
  const yes = el(doc, "button", { type: "button", class: "btn", "data-vf-consent": "granted" }, w.accept);
  no.addEventListener("click", () => onDecide("denied"));
  yes.addEventListener("click", () => onDecide("granted"));
  actions.append(no, yes);
  row.append(box, actions);
  root.append(row);
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape") onDecide("denied");
  });
  host.append(root);
  let ro: ResizeObserver | undefined;
  if (sheet) {
    const fit = (): void => {
      box.style.removeProperty("max-height");
      const cs = win.getComputedStyle(box);
      const need = head.offsetHeight + parseFloat(cs.lineHeight);
      if (need > parseFloat(cs.maxHeight)) box.style.setProperty("max-height", `${String(Math.ceil(need))}px`);
    };
    fit();
    const watch = new win.ResizeObserver(fit);
    watch.observe(head);
    ro = watch;
  }
  return {
    root,
    accept: yes,
    close: () => {
      ro?.disconnect();
      root.remove();
    },
  };
}

function storage(win: Win): Storage | undefined {
  try {
    return win.localStorage;
  } catch {
    return undefined;
  }
}

/** R3: the state sentence of the stored decision, in the page's language. */
export function stateSentence(win: Win, states: ConsentWords["states"]): string {
  const st = stateOf(readStored(storage(win)), win.Date.now());
  const day = st.day;
  return st.key === "none" || day === null ? states.none : states[st.key].replace("{date}", () => formatDay(day, win.document.documentElement.lang));
}

/** The footer's settings link, delegated on the document, so it works on every page with the dialog. */
function onSettingsLink(win: Win, open: () => void): void {
  win.document.addEventListener("click", (ev) => {
    const link = ev.target instanceof win.Element ? ev.target.closest("[data-vf-consent-settings]") : null;
    if (link === null) return;
    ev.preventDefault();
    open();
  });
}

/** One dialog at a time: opening again replaces the one on screen, and the accept control takes the focus. */
function dialog(win: Win, host: Element, w: ConsentWords): { open: (stateText: string | undefined, sheet: boolean, onDecide: (d: Decision) => void) => void; close: () => void } {
  let current: Panel | undefined;
  const close = (): void => {
    current?.close();
    current = undefined;
  };
  return {
    open: (stateText, sheet, onDecide) => {
      close();
      const p = openPanel(win, host, w, stateText, sheet, onDecide);
      current = p;
      win.queueMicrotask(() => {
        p.accept.focus();
        // on a lab page type the bar stands below the hold until the whole sheet has come (`lib/late-sheet.ts`): a hidden
        // control takes no focus, so it takes it when the hold goes, if this panel is still the one on screen
        if (win.document.activeElement !== p.accept) win.document.addEventListener(LATE_SHEET_EVENT, () => current === p && p.accept.focus(), { once: true });
      });
    },
    close,
  };
}

/** A measured page's bar: the consent default, the remembered decision, and gtag and Clarity after consent only. */
export function mountBar(win: Win, host: Element, c: ConsentConfig & { mode: "bar" }, Clarity: ClarityApi): void {
  const document = win.document;
  const window = win as GtagWindow;
  const { tag, clarity } = c;
  const ui = dialog(win, host, c);

  /**
   * gtag.js processes `arguments` OBJECTS on the dataLayer and silently ignores arrays (#378 review): a rest-parameter
   * array here would load the tag and record nothing. So this is Google's own snippet, `arguments` and all.
   */
  // the parameters type the call sites; `arguments` is what is pushed
  function gtag(..._args: unknown[]): void {
    window.dataLayer = window.dataLayer ?? [];
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer.push(arguments);
  }

  /** The one way an event leaves the shell: a name off the list, typed parameters, nothing else. */
  function send(e: TrackedEvent | null): void {
    if (e === null || window.vfAnalytics !== true) return;
    gtag("event", e.name, e.params);
  }

  /**
   * The ONE listener (GA rules 4, 7): delegated on `document`, on the shell and never on a tile. Installed once: only
   * the first `load()` of the page reaches it (`vfGtagLoaded`).
   */
  function listen(): void {
    const lang = isLang(document.documentElement.lang) ? document.documentElement.lang : "de";
    document.addEventListener("click", (ev) => {
      const target = ev.target instanceof win.Element ? ev.target.closest("a") : null;
      send(clickEvent(factsOf(target), lang));
    });
    // #1003: a copy of the endpoint chip, announced by the copy script with the chip's surface word
    document.addEventListener(ENDPOINT_COPY_EVENT, (ev) => send(copyEvent((ev as CustomEvent<{ surface?: unknown } | null>).detail?.surface, lang)));
    // #992: a copy on the developers page — a config or a curl, and the tab — never what was copied
    document.addEventListener(CODE_COPY_EVENT, (ev) => send(devCopyEvent((ev as CustomEvent<unknown>).detail, lang)));
    // #938: a card's fold loaded its next entries — the card's kind and the step, never what it lists
    document.addEventListener("vf:card-more", (ev) => send(cardMoreEvent((ev as CustomEvent<unknown>).detail, lang)));
    // #939: a card refreshed in place — its kind, manual or auto (sampled by the script), changed or unchanged
    document.addEventListener("vf:card-refresh", (ev) => send(cardRefreshEvent((ev as CustomEvent<unknown>).detail, lang)));
    // #564: which rung of the location ladder the home settled on — once per page, the source word only, never the
    // place. The location island marks the root and fires `vf:location`; whichever happened first is read.
    let located = false;
    const locate = (source: unknown): void => {
      // the home's automatic reload is no visit: no page-load event (2.4.3)
      if (located || !isLocationSource(source) || isAutomaticReload(window.location.href)) return;
      located = true;
      send(event("location_source", { lang, method: source }));
    };
    const marked = document.documentElement.getAttribute("data-vf-location");
    if (marked !== null) locate(marked);
    else document.addEventListener("vf:location", (ev) => locate((ev as CustomEvent<{ source?: unknown } | null>).detail?.source), { once: true });
  }

  // A late place page's one reload by script (`lib/late-reload.ts`) is the same visit of the same page. Its mark is
  // read and removed once, here, whatever the consent (`lib/late-mark.ts`): it never outlives the page it was left for.
  const lateReload = takeLateReload(() => window.sessionStorage, window.location.pathname + window.location.search);

  /** `atMount`: consent was given before this page, so the page before the reload has sent its view already. */
  function load(atMount = false): void {
    if (window.vfAnalytics === true) return;
    window.vfAnalytics = true;
    gtag("consent", "update", { analytics_storage: "granted" });
    // #1185 R3: agreed again after a decline on this same page — the tag is there, only the signal changes back.
    if (window.vfGtagLoaded === true) {
      if (clarity !== undefined && clarityStarted(window)) Clarity.consentV2({ ...CLARITY_GRANTED });
      return;
    }
    window.vfGtagLoaded = true;
    const s = document.createElement("script");
    s.async = true;
    s.src = `${GTAG_ORIGIN}/gtag/js?id=${encodeURIComponent(tag)}`;
    document.head.appendChild(s);
    gtag("js", new win.Date());
    const lang = isLang(document.documentElement.lang) ? document.documentElement.lang : "de";
    // page_view by route and language only (rule 5): gtag's own automatic page_view is switched off so the
    // parameters are ours and never the URL. G3 (#716): every hit carries the page's origin and path only — the
    // query and the fragment are cut from page_location AND page_referrer.
    gtag("config", tag, { send_page_view: false, page_location: cleanLocation(window.location.href), page_referrer: cleanLocation(document.referrer) });
    // The home's automatic 20-minute reload (`?r=auto`) is no visit, so it sends no page_view (2.4.3). gtag still
    // loads, so a click on that render is counted like any other.
    // Nor is the late block's reload, when consent was there before it: the first load sent the view. A reader who
    // agrees on the reloaded page has sent none yet, so the click always sends it.
    if (!(atMount && lateReload)) {
      if (!isAutomaticReload(window.location.href)) send(pageView(window.location.pathname, lang));
    }
    listen();
    // #717: after consent only — this is the one call site (test/clarity-717.test.ts pins it).
    if (clarity !== undefined) startClarity(clarity, Clarity, window);
  }

  function decide(v: Decision): void {
    writeStored(storage(win), v, win.Date.now());
    ui.close();
    if (v === "granted") {
      load();
      // The decision is counted once, at the click (#477): `load()` also runs on every page of a visitor whose
      // consent is remembered, and sending the event there counted one consent per page view.
      send(event("consent_accept", {}));
      return;
    }
    // "denied" is counted by sending nothing (rule 5): the decision is the hit. It also removes what an EARLIER
    // consent left behind (F-10). #1185 R4: a decline from the settings dialog after a consent on this page
    // withdraws it here and now.
    if (window.vfAnalytics === true) {
      window.vfAnalytics = false;
      gtag("consent", "update", { analytics_storage: "denied" });
    }
    withdrawClarity(window, Clarity);
    expireGaCookies(document, window.location.hostname);
    expireClarityCookies(document, window.location.hostname);
  }

  gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" });
  // R3: the footer's settings link opens the dialog with the current state and both buttons.
  onSettingsLink(win, () => {
    const stateText = stateSentence(win, c.states);
    ui.open(stateText, isConsentSheet({ clarity, stateText }), decide);
  });
  const was = standing(readStored(storage(win)), win.Date.now());
  if (was?.decision === "granted") {
    load(true);
    return;
  }
  if (was?.decision === "denied") return;
  // R1: nothing stored, or the decision ran out. Closing the page without an answer stores nothing.
  // LCP 2 (owner 2026-12-20): the sheet opens once the main content has painted, so a first visit's largest paint is
  // the page's own answer, not the question. Its words, its choices and what loads (nothing before an answer: the
  // consent default above is set at once) are the same; only the moment it appears moves by a frame.
  afterMainPaint(win, () => ui.open(undefined, isConsentSheet({ clarity, stateText: undefined }), decide));
}

/**
 * Runs `f` after the next frame has painted: a frame callback, then a task (the frame's paint comes between them). A
 * hidden tab paints nothing, so there it is a task alone (the same split as the late sheet's `lift`, `lib/late-sheet.ts`).
 */
export function afterMainPaint(win: Win, f: () => void): void {
  if (win.document.hidden || typeof win.requestAnimationFrame !== "function") win.setTimeout(f, 0);
  else win.requestAnimationFrame(() => win.setTimeout(f, 0));
}

/** An unmeasured page's settings dialog: opened by the footer link or the settings address, and it loads nothing. */
export function mountSettings(win: Win, host: Element, c: ConsentWords): void {
  const ui = dialog(win, host, c);
  const decide = (v: Decision): void => {
    writeStored(storage(win), v, win.Date.now());
    ui.close();
    if (v === "granted") return; // R4: stored, and nothing loaded on this page
    expireGaCookies(win.document, win.location.hostname);
    expireClarityCookies(win.document, win.location.hostname);
  };
  // The settings dialog is never a sheet: it always carries the state sentence.
  const open = (): void => ui.open(stateSentence(win, c.states), false, decide);
  onSettingsLink(win, open);
  if (win.location.hash === `#${PRIVACY_SETTINGS_ANCHOR}`) open();
}

/** The page's entry: the host's configuration decides which of the two runs. */
export function mountConsent(win: Win, Clarity: ClarityApi): void {
  const host = win.document.querySelector(CONSENT_HOST);
  const raw = host?.getAttribute("data-config");
  if (host === null || raw === null || raw === undefined) return;
  const c = JSON.parse(raw) as ConsentConfig;
  if (c.mode === "bar") mountBar(win, host, c, Clarity);
  else mountSettings(win, host, c);
}
