/**
 * #1081 in the shell: the charging filter's address keys (`ev_*`) travel to the digest from every surface that lists
 * chargers — the place page and the home (and the island's re-ask), the pager's next page and the card's refresh of
 * the charging card only, a station page's live part, a motorway page and its radius view — cut to their shape and
 * nothing else (D3); any of them makes the page a person's view (D2: noindex, noarchive, the canonical unfiltered;
 * robots.txt and the sitemaps never name one); a topic choice without the charging card ignores them (D8); the
 * re-fetch sends no analytics event of its own (D10).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import { all, first } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { EVENTS } from "../src/analytics/events.js";
import { REFRESH_SOURCE } from "./script-source.js";
import { CHARGING_PAIR } from "../src/lib/charging-pair.js";
import { cardRefreshAsk } from "../src/lib/card-refresh.js";
import { CHARGING_FILTER_KEYS, carriesChargingFilterForm, chargingFilterForTopics, chargingFilterForward, hasChargingFilter, keepChoicesInChargingForm } from "../src/lib/charging-filter.js";
import { motorwayViewQuery, carriesMotorwayForm } from "../src/lib/motorway.js";
import { stationLiveChoice } from "../src/features/station/choice.js";
import { robotsTxt } from "../src/site/discovery.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { ISLAND_SOURCE } from "./script-source.js";

const q = (s: string): URLSearchParams => new URLSearchParams(s);
const src = (...p: string[]): string => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "src", ...p), "utf8");

describe("the keys the shell forwards (#1081 D3)", () => {
  it("each value by its shape, lower-cased, in a fixed order", () => {
    expect(chargingFilterForward(q("ev_kw=hpc,ac&ev_op=EnBW&ev_free=1&ev_plug=ccs2&ev_plug=type2"))).toBe("ev_op=enbw&ev_kw=hpc%2Cac&ev_plug=ccs2&ev_plug=type2&ev_free=1");
    expect(chargingFilterForward(q("ev_op=-"))).toBe("ev_op=-");
    // #1081 phase 2: the terms of use travel too, after "free now"
    expect(chargingFilterForward(q("ev_term=open247,card&ev_free=1"))).toBe("ev_free=1&ev_term=open247%2Ccard");
  });

  it("#1081 phase 2: the browser scripts carry every key of the list — one rule for both (`charging-pair.ts`)", () => {
    expect(CHARGING_PAIR.source).toBe(`^ev_(?:${CHARGING_FILTER_KEYS.map((k) => k.replace("ev_", "")).join("|")})=[A-Za-z0-9%,._-]{1,200}$`);
    for (const script of [INLINE_SCRIPTS.refresh, INLINE_SCRIPTS.island]) expect(script).toContain(String(CHARGING_PAIR));
  });

  it("drops markup, a value of 300 characters, other keys, and stops at 16 values a key", () => {
    expect(chargingFilterForward(q(`ev_op=${encodeURIComponent("<script>alert(1)</script>")}`))).toBe("");
    expect(chargingFilterForward(q(`ev_op=${"a".repeat(300)}`))).toBe("");
    expect(chargingFilterForward(q("topics=charging&lang=de&at=pt:1,2"))).toBe("");
    expect(chargingFilterForward(q(Array.from({ length: 40 }, () => "ev_kw=hpc").join("&"))).split("&")).toHaveLength(16);
  });

  it("any ev_* key — even one whose value is dropped — is a filtered view (D2)", () => {
    for (const k of CHARGING_FILTER_KEYS) expect(hasChargingFilter(q(`${k}=x`)), k).toBe(true);
    expect(hasChargingFilter(q("ev_kw=abc"))).toBe(true);
    expect(hasChargingFilter(q("topics=charging"))).toBe(false);
  });

  it("D8: a topic choice without the charging card ignores the keys", () => {
    expect(chargingFilterForTopics(q("topics=charging&ev_kw=hpc"), ["charging"])).toBe("ev_kw=hpc");
    expect(chargingFilterForTopics(q("topics=fuel&ev_kw=hpc"), ["fuel"])).toBe("");
    expect(chargingFilterForTopics(q("ev_kw=hpc"), null)).toBe("ev_kw=hpc");
  });
});

describe("every surface forwards them (#1081 C7, D9)", () => {
  it("the charging card's refresh keeps its filter", () => {
    expect(cardRefreshAsk(q("place=koeln&card=charging&lang=de&ev_free=1"))?.params.toString()).toBe("ev_free=1");
    expect(cardRefreshAsk(q("place=koeln&card=roads&lang=de&ev_free=1"))?.params.toString()).toBe("");
    expect(cardRefreshAsk(q("station=koeln-hbf&card=around&lang=de&ev_kw=ac"))?.params.toString()).toBe("ev_kw=ac");
  });

  it("a station page's live part and a motorway page (kept across its redirect)", () => {
    expect(stationLiveChoice(q("platform=4&ev_op=ionity"))).toBe("platform=4&ev_op=ionity");
    expect(motorwayViewQuery(q("r=30&ev_kw=hpc"))).toBe("r=30&ev_kw=hpc");
  });

  // the place's cards from viafrei-api carry no charging filter yet (the digest forwarded the ev_* keys; the API's
  // charging read takes min_kw, connector, operator and access, not yet mapped): the island still sends the address
  it("the island's re-ask sends the filter in the body", () => {
    // the island reads the address and sends it in the body (#1081), as shipped
    expect(ISLAND_SOURCE).toContain("charging_: i.charging_");
  });
});

describe("a filtered page is a person's view (#1081 D2)", () => {
  it("the place page and the home are noindex; the station page noindex, follow, noarchive", () => {
    expect(src("pages", "[lang]", "place", "[slug].astro")).toContain("hasChargingFilter(Astro.url.searchParams)");
    expect(src("layouts", "PlacePage.astro")).toContain('robots={opened || filtered ? "noindex, noarchive" : "noarchive"}');
    expect(src("layouts", "Home.astro")).toContain("const filtered = isFilteredView(Astro.url.searchParams) || hasChargingFilter(Astro.url.searchParams);");
    expect(src("layouts", "StationPage.astro")).toContain('"noindex, follow, noarchive"');
  });

  it("robots.txt names no ev_* key (the sitemaps list paths only)", () => {
    expect(robotsTxt()).not.toMatch(/ev_/);
  });

  it("a fragment carrying the bar lets its page submit to itself (form-action 'self')", () => {
    const bar = '<form class="tpf evf" method="get" action="#mw-charging">';
    expect(carriesChargingFilterForm(bar)).toBe(true);
    expect(carriesMotorwayForm(bar)).toBe(true);
    expect(carriesMotorwayForm("<section></section>")).toBe(false);
    // every page carries the header's search form, so `Base` declares a form to this origin before the first byte; the
    // station page's cards, written after it, need no flag of their own
    expect(src("layouts", "Base.astro")).toContain("Astro.locals.hasForm = true;");
    expect(src("layouts", "StationPage.astro")).not.toContain("hasForm");
  });
});

describe("the re-fetch (#1081 D1, D10)", () => {
  it("compiles, re-fetches the card alone, follows the address, announces the count and keeps focus", () => {
    expect(() => new Script(INLINE_SCRIPTS.refresh)).not.toThrow();
    const charging = src("lib", "card-refresh", "charging.ts");
    expect(charging).toContain('document.addEventListener("submit", onForm);');
    expect(charging).toContain('document.addEventListener("change", onForm);');
    expect(charging).toContain("history.replaceState(history.state");
    expect(charging).toContain('sayCount(a, ".evf__count, .evf__none");');
    expect(charging).toContain("if (same) a.querySelector<HTMLElement>(same)?.focus();");
  });

  it("D10: EVENTS gained no filter event, and a filter's re-fetch tells nobody", () => {
    // the nine of #1081's day plus #992's two (the business CTA, the developer copy) — none of them a filter's
    expect(EVENTS).toHaveLength(11);
    expect(EVENTS.filter((e) => /filter/u.test(e))).toEqual([]);
    expect(REFRESH_SOURCE).toContain('return refresh(a, "filter", landed);');
    expect(REFRESH_SOURCE).toContain('if (how === "filter" ||');
    expect(src("lib", "card-refresh", "charging.ts") + src("lib", "card-refresh", "board.ts")).not.toMatch(/dispatchEvent|gtag|dataLayer/);
  });
});

describe("a no-script submit keeps the page's other choices (#1081 review 5)", () => {
  const FORM = '<section><form class="tpf evf" method="get" action="#pcard-charging" aria-label="Filter"><select name="ev_op"></select></form></section>';
  it("the topic choice, a station's board choice and a motorway page's view ride along as escaped hidden inputs", () => {
    const out = keepChoicesInChargingForm(FORM, q("topics=charging,parking&platform=4&to=K%C3%B6ln&mode=rail&access=1&f=1&layer=closures&layer=charging&r=50&from=12&dir=pos"));
    const form = first(out, "form.tpf.evf");
    expect(form?.attrs.action).toBe("#pcard-charging");
    expect(form?.attrs["aria-label"]).toBe("Filter");
    const hidden = all(out, 'form.evf input[type="hidden"]').map((e) => [e.attrs.name, e.attrs.value]);
    // right after the form opens, in CHARGING_FORM_KEEPS order, the form's own select after them
    expect(hidden).toEqual([["topics", "charging,parking"], ["f", "1"], ["layer", "closures"], ["layer", "charging"], ["r", "50"], ["from", "12"], ["to", "Köln"], ["dir", "pos"], ["platform", "4"], ["mode", "rail"], ["access", "1"]]);
    expect(all(out, "form.evf select")).toHaveLength(1);
  });
  it("never carries the form's own ev_* keys nor an unnamed key; a value cannot break out of its attribute", () => {
    const out = keepChoicesInChargingForm(FORM, q('ev_op=enbw&utm_source=x&topics="><script>x</script>'));
    expect(out).not.toContain('name="ev_op" value');
    expect(out).not.toContain("utm_source");
    expect(all(out, "script")).toHaveLength(0);
    expect(all(out, 'input[type="hidden"]').map((e) => e.attrs.value)).toEqual(['"><script>x</script>']);
    expect(out).toContain('value="&quot;&gt;&lt;script&gt;x&lt;/script&gt;"');
  });
  it("a fragment without the form, or a page with no other choice, is unchanged", () => {
    expect(keepChoicesInChargingForm("<p>x</p>", q("topics=charging"))).toBe("<p>x</p>");
    expect(keepChoicesInChargingForm(FORM, q("ev_op=enbw"))).toBe(FORM);
  });
  it("the place block, the station page and the motorway page embed their fragments through it", () => {
    expect(src("components", "PlaceBlock.astro")).toContain("keepChoicesInChargingForm(applyTopics(place.html, topics), Astro.url.searchParams)");
    // the station's and the motorway's cards are their late bodies, written once the card reads answered
    expect(src("components", "StationMain.astro")).toContain("keepChoicesInChargingForm(read.value.html, Astro.url.searchParams)");
    expect(src("components", "MotorwayBody.astro")).toContain("keepChoicesInChargingForm(html, Astro.url.searchParams)");
  });
});
