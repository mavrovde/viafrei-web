/**
 * #707 — the web third of the key test, on viafrei-api (row #32): the public route `/fragment/sid` passes a SID figure
 * on only for the visitor's click, and the click script stores only the acceptance itself (`test/sid-store.test.ts`).
 *
 *  - GET (and every other method) is a 405; a request without the click's token, or with a stale version, is a 403 and
 *    the API is NOT asked; a malformed request is a 400, not asked either;
 *  - with the token, `/v1/parking-options` is read once at the card's point with `accept_terms` (the token as the API's
 *    `meta.terms` names it), and the asked sites' figures, the terms' note and their source lines are answered,
 *    `private, no-store`, `noindex`; a failed or refused read is a 502, and the script then says the one quiet line;
 *  - #54: the note is the data steward's condition note verbatim, the source line the API's SID attribution (AC3); no figure is an
 *    empty block, no zero and no line saying so (AC6); a failed read leaves one quiet line in the card and no banner (AC4, api #111 K2);
 *  - the lorry card of a place carries the gate (no figure) where the API withholds one; the script holds no cookie,
 *    no session or indexed storage and no beacon, and asks only `/fragment/sid`.
 */
import { all, first, text, type El } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { BLOCKS_COPY } from "../src/blocks/copy.js";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { SID_ACCEPT, SID_DEADLINE_MS, SID_JS, SID_ROUTE, sidFiguresHtml, sidGateHtml, sidRoadGateHtml, sidRoute } from "../src/lib/sid.js";
import { LIVE_LANGS as LANGS } from "../src/site/pages.js";
import { createApiCache } from "../src/api/cache.js";
import { SID_CREDIT, SID_FAMILY } from "../e2e/api-world-sid.js";
import { API_BASE, createApiMock, problem, snapshotOf, type MockReply } from "./api-mock.js";

const AT = "50.940000,6.957500";
/** A literal for a RegExp. */
type Row = Record<string, unknown>;
const recorded = snapshotOf<{ data: Row[]; meta: Record<string, unknown> }>("listParkingOptions")!;
const site = (id: string, name: string, occupancy: Row | null, termsRequired: boolean): Row => ({ ...recorded.data[0], id, name, kind: "truck", sourceFamily: SID_FAMILY, termsRequired, occupancy, distanceM: 900 });
/** The API's answer: with `accept_terms` the figures, without it the rows withheld. */
const answer = (url: URL): MockReply => {
  const accepted = url.searchParams.get("accept_terms") === SID_ACCEPT;
  const data = [site("sid:4711", "Rastplatz Sidfeld", accepted ? { state: "open", free: 987, total: 1000 } : null, !accepted), site("sid:4712", "Rastplatz Nord", accepted ? { state: "open", free: 3, total: 40 } : null, !accepted)];
  return { status: 200, body: { data, meta: { ...recorded.meta, attribution: [...(recorded.meta["attribution"] as Row[]), SID_CREDIT] } } };
};
function api(reply: (url: URL) => MockReply = answer) {
  const m = createApiMock({ fields: "all", respond: { listParkingOptions: reply, listMotorwayParking: reply } });
  return { m, o: { cache: createApiCache({ baseUrl: API_BASE, fetchImpl: m.fetch, env: {} }), timeoutMs: 2000 } };
}
const post = (body: unknown, type = "application/json"): Request =>
  new Request(`https://viafrei.de${SID_ROUTE}`, { method: "POST", headers: { "content-type": type }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("#707: POST /fragment/sid", () => {
  // the API's accepted answer carries termsRequired false (viafrei-api store test
  // TestASIDReportIsWithheldUntilItsTermsAreAccepted), so the cards' guard on termsRequired keeps every revealed figure
  it.each([...LANGS])("%s: the accepted answer's figures show, at a point and on a road (the cards' terms guard keeps them)", async (lang) => {
    for (const where of [{ at: AT }, { road: "A3" }]) {
      const { o } = api();
      const body = await (await sidRoute(post({ ...where, ids: "sid:4711,sid:4712", lang, accept: SID_ACCEPT }), o)).text();
      const states = all(body, ".pcard__state").map((e) => text(e));
      expect(states, `${lang} ${JSON.stringify(where)}`).toHaveLength(2);
      expect(states.join(" "), lang).toMatch(/987/u);
    }
  });

  it("the token is the API's own (meta.terms), the deadline the owner's two seconds", () => {
    expect((recorded.meta["terms"] as Row[]).map((t) => t["accept"])).toContain(SID_ACCEPT);
    expect(SID_DEADLINE_MS).toBeLessThanOrEqual(2_000);
  });

  it("GET is a 405; nothing is asked", async () => {
    const { m, o } = api();
    const r = await sidRoute(new Request(`https://viafrei.de${SID_ROUTE}?ids=1&lang=de&accept=${SID_ACCEPT}`), o);
    expect(r.status).toBe(405);
    expect(m.calls).toEqual([]);
  });

  it("without the click's token: 403, the API not asked, no figure", async () => {
    const { m, o } = api();
    for (const accept of [undefined, "", "sid-terms-0", `${SID_ACCEPT} `, true]) {
      const r = await sidRoute(post({ at: AT, ids: "sid:4711", lang: "de", accept }), o);
      expect(r.status, String(accept)).toBe(403);
      expect(await r.text()).not.toContain("987");
    }
    expect(m.calls).toEqual([]);
  });

  it("a malformed request: 400, the API not asked", async () => {
    const { m, o } = api();
    const many = Array.from({ length: 41 }, (_, i) => String(i + 1)).join(",");
    const bad = [
      post({ at: AT, ids: "a b", lang: "de", accept: SID_ACCEPT }),
      post({ at: AT, ids: "1", lang: "xx", accept: SID_ACCEPT }),
      post({ at: AT, ids: many, lang: "de", accept: SID_ACCEPT }),
      post({ at: "Köln", ids: "1", lang: "de", accept: SID_ACCEPT }),
      post({ ids: "1", lang: "de", accept: SID_ACCEPT }),
      post({ at: AT, road: "A1", ids: "1", lang: "de", accept: SID_ACCEPT }),
      post({ at: null, road: "a1", ids: "1", lang: "de", accept: SID_ACCEPT }),
      post({ road: "A1/x", ids: "1", lang: "de", accept: SID_ACCEPT }),
      post({ road: 1, ids: "1", lang: "de", accept: SID_ACCEPT }),
      post("ids=1&lang=de", "application/x-www-form-urlencoded"),
      post("{not json"),
    ];
    for (const req of bad) expect((await sidRoute(req, o)).status).toBe(400);
    expect(m.calls).toEqual([]);
  });

  it("with the token: one read with accept_terms at the card's point, the asked sites' figures, the notice and the line of sources, never cached or indexed", async () => {
    const { m, o } = api();
    const r = await sidRoute(post({ at: AT, ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o);
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).toMatch(/^<div class="sid-figures"><p class="pcard__note sid-notice[^]*<\/p><ul class="pcard__list"><li>[^<]*<span translate="no">Rastplatz Sidfeld<\/span>[^]*987[^]*<\/li><\/ul><footer class="sources__line">[^]*<p class="tile__licence">[^]*<a href="\/terms#sid">https:\/\/viafrei\.de\/terms#sid<\/a><\/p><\/div><\/details><p class="sources__view">[^]*<\/footer><\/div>$/u);
    expect(body).not.toContain("Rastplatz Nord");
    expect(body).toContain("Stellplatz-Informationsdienst (SID)");
    // the publisher stands in view beside the figures, not only inside the closed line; the words of its notes find no room there and stand in the notice above it
    expect(all(body, ".sources__view").map((x) => text(x)).join(" ")).toBe("Toll Collect GmbH (SID)");
    expect(body).not.toContain("OpenStreetMap");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(m.calls.map((c) => [c.operationId, c.url.searchParams.get("at"), c.url.searchParams.get("kind"), c.url.searchParams.get("accept_terms")])).toEqual([["listParkingOptions", AT, "truck", SID_ACCEPT]]);
    // the visitor's own read: never kept, a second click reads again
    await sidRoute(post({ at: AT, ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o);
    expect(m.calls.length).toBe(2);
  });

  it("a site from another list: that list's line beside the figures' one line, whose words stay the register's", async () => {
    const list = { ...SID_CREDIT, family: "autobahn_list", text: "Zeile der Rastplatzliste", publisher: "P" };
    const { o } = api((url) => {
      const a = answer(url) as { status: number; body: { data: Row[]; meta: { attribution: Row[] } } };
      const data = a.body.data.map((x) => ({ ...x, sourceFamily: "autobahn_list", occupancy: x["occupancy"] === null ? null : { ...(x["occupancy"] as Row), sourceFamily: SID_FAMILY } }));
      return { status: 200, body: { data, meta: { ...a.body.meta, attribution: [...a.body.meta.attribution, list] } } };
    });
    const body = await (await sidRoute(post({ at: AT, ids: "sid:4711,sid:4712", lang: "de", accept: SID_ACCEPT }), o)).text();
    const said = all(body, "p.credit").map((e) => text(e));
    expect(said).toHaveLength(2);
    expect(said.filter((x) => x.startsWith(String(SID_CREDIT.text)))).toHaveLength(1);
    expect(said.filter((x) => x.startsWith("Zeile der Rastplatzliste"))).toHaveLength(1);
  });

  it("a motorway's gate (road, no point): one read of listMotorwayParking with accept_terms, the asked sites' figures", async () => {
    const { m, o } = api();
    // the click script sends both attributes, the absent one as null
    const r = await sidRoute(post({ at: null, road: "A7", ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o);
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).toMatch(/^<div class="sid-figures"><p class="pcard__note sid-notice[^]*<\/p><ul class="pcard__list"><li>[^]*Rastplatz Sidfeld[^]*987[^]*<\/li><\/ul>/u);
    expect(body).not.toContain("Rastplatz Nord");
    expect(body).toContain("Stellplatz-Informationsdienst (SID)");
    expect(m.calls.map((c) => [c.operationId, c.url.pathname.endsWith("/v1/motorways/A7/parking-options"), c.url.searchParams.get("accept_terms")])).toEqual([["listMotorwayParking", true, SID_ACCEPT]]);
  });

  it("#54 AC6: a site the API still withholds, none asked of it, or a reading with no figure: an empty block, nothing shown, never a zero", async () => {
    const withheld = api((url) => {
      const a = answer(url) as { status: number; body: { data: Row[]; meta: Row } };
      return { status: 200, body: { ...a.body, data: a.body.data.map((x) => ({ ...x, termsRequired: true, occupancy: null })) } };
    });
    const empty = api((url) => {
      const a = answer(url) as { status: number; body: { data: Row[]; meta: Row } };
      return { status: 200, body: { ...a.body, data: a.body.data.map((x) => ({ ...x, occupancy: { free: null, total: null, state: null } })) } };
    });
    for (const [o, ids] of [[withheld.o, "sid:4711"], [api().o, "sid:9999"], [empty.o, "sid:4711"]] as const) {
      const r = await sidRoute(post({ at: AT, ids, lang: "en", accept: SID_ACCEPT }), o);
      expect(r.status).toBe(200);
      expect(await r.text()).toBe('<div class="sid-figures"></div>');
    }
    // a stated full site is a figure (a state), not the empty block
    expect(all(sidFiguresHtml("de", [site("sid:1", "Voll", { free: 0, total: 40, state: "full" }, false)], ""), ".sid-figures li").length).toBe(1);
    // the copy holds no line for "no figure" or "failed" in any language
    for (const lang of LANGS) expect(Object.keys(BLOCKS_COPY[lang].sid), lang).toEqual(["head", "button", "accept", "terms", "noScript", "loading", "remember", "forget", "accepted", "notice", "unread"]);
  });

  it("#54 AC1 (ruling): each figure carries its reading time; a row without one shows none", () => {
    const now = new Date("2026-12-17T13:10:00Z");
    const html = sidFiguresHtml("de", [site("sid:4711", "Rastplatz Sidfeld", { state: "open", free: 9, total: 40, observedAt: "2026-12-17T13:05:00Z" }, false), site("sid:4712", "Rastplatz Nord", { state: "open", free: 3, total: 40 }, false)], "", now);
    const [one, two] = all(html, ".sid-figures li");
    const t = one === undefined ? null : first(one, "time");
    expect(t?.attrs["datetime"]).toBe("2026-12-17T13:05:00.000Z");
    expect(t === null ? "" : text(t)).toBe("Stand 14:05");
    expect(two === undefined ? "missing" : all(two, "time").length).toBe(0);
    for (const lang of LANGS) {
      const t = first(sidFiguresHtml(lang, [site("sid:4711", "S", { state: "open", free: 9, total: 40, observedAt: "2026-12-17T13:05:00Z" }, false)], "", now), ".sid-figures li time");
      const [pre, post] = BLOCKS_COPY[lang].mw.page.stand.split("{t}");
      const shown = t === null ? "" : text(t);
      expect(shown.startsWith(pre ?? "") && shown.endsWith(post ?? "") && /\d/u.test(shown), `${lang}: ${shown}`).toBe(true);
    }
  });

  it("#54 AC3: beside the figures the data steward's condition note, verbatim (de, en); every language keeps the source, section 2 and the link", () => {
    // the ruling (web#54, the data steward's comment of 2026-12-17) and the source register's `toll_collect_sid` condition
    // note: written out here, not read from the copy the page renders
    const RULED = {
      de: "Lkw-Stellplatzbelegung: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek. Die Angaben können ungenau, unvollständig oder veraltet sein; keine Gewähr. Es gelten die Nutzungsbedingungen, Abschnitt 2: https://viafrei.de/terms#sid",
      en: "Truck-parking occupancy: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek. The figures may be inaccurate, incomplete or out of date; no warranty. ViaFrei's terms of use, section 2, apply: https://viafrei.de/en/terms#sid",
    } as const;
    const note = (lang: (typeof LANGS)[number]): El | null => first(sidFiguresHtml(lang, [site("sid:4711", "Rastplatz Sidfeld", { state: "open", free: 987, total: 1000 }, false)], ""), ".sid-figures p.tile__licence");
    for (const lang of ["de", "en"] as const) {
      const p = note(lang);
      expect(p === null ? "" : text(p), lang).toBe(RULED[lang]);
    }
    for (const lang of LANGS) {
      const p = note(lang);
      const shown = p === null ? "" : text(p);
      const href = lang === "de" ? "/terms#sid" : `/${lang}/terms#sid`;
      const a = p === null ? null : first(p, "a");
      expect(a?.attrs["href"], lang).toBe(href);
      expect(a === null ? "" : text(a), lang).toBe(`https://viafrei.de${href}`);
      expect(shown.endsWith(`: https://viafrei.de${href}`), lang).toBe(true);
      expect(shown, lang).toContain(": Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek. ");
      expect(shown, lang).toMatch(/\b2\b/u);
      if (lang !== "de") expect(shown, lang).not.toContain("keine Haftung");
    }
    expect(note("de") === null ? "" : text(note("de")!)).not.toContain("keine Haftung");
  });

  it("#54 AC3: the source line under the figures is the API's SID attribution, the ruling's line in full", async () => {
    const { o } = api();
    const body = await (await sidRoute(post({ at: null, road: "A7", ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o)).text();
    // the ruling's attribution line, whole, linked to the provider's conditions (the API's licence link)
    const LINE = "Lkw-Stellplätze: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek, Nutzungsbedingungen Version 1.0 (Stand 10.04.2026)";
    const credits = all(body, ".sid-figures p.credit");
    expect(credits.length).toBe(1);
    const [credit] = credits;
    const links = credit === undefined ? [] : all(credit, "a");
    expect(links[0] === undefined ? "" : text(links[0])).toBe(LINE);
    expect(SID_CREDIT.text).toBe(LINE);
    expect(links.map((a) => a.attrs["href"])).toEqual(["https://company.toll-collect.de/static/media/dokumente/sid/agb-sid.pdf", "https://company.toll-collect.de/static/media/dokumente/sid/agb-sid.pdf"]);
  });

  it("a refused or failed read of the API: 502, which the script answers with the card's one quiet line (api #111 K2; no banner, #54 AC4)", async () => {
    for (const s of [403, 503]) {
      const { o } = api(() => problem(s, "x"));
      expect((await sidRoute(post({ at: AT, ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o)).status, String(s)).toBe(502);
    }
  });
});

describe("#707: the gate on the lorry card", () => {
  it("names the point and the withheld sites, holds the hidden button, the terms link and no figure", () => {
    const g = sidGateHtml("de", AT, ["sid:4711", "sid:4712", "sid:4711"]);
    expect(g).toMatch(/^<div class="sid-gate" data-sid-at="50.940000,6.957500" data-sid-ids="sid:4711,sid:4712" data-sid-lang="de" data-sid-accept="sid-terms-1">/u);
    expect(g).toContain('<button type="button" class="sid-gate__btn" hidden>');
    expect(g).toContain('<a href="/terms#sid">');
    expect(sidGateHtml("de", AT, [])).toBe("");
    expect(sidGateHtml("de", "x", ["sid:1"])).toBe("");
  });
});

describe("#707: the gate on a motorway's parking card (today's digest gate under the listed ITP lorry parks)", () => {
  it("names the road and the withheld sites, no point and no figure", () => {
    const g = sidRoadGateHtml("en", "A7", ["sid:4711", "sid:4711"]);
    expect(g).toMatch(/^<div class="sid-gate" data-sid-road="A7" data-sid-ids="sid:4711" data-sid-lang="en" data-sid-accept="sid-terms-1">/u);
    expect(g).not.toContain("data-sid-at");
    expect(first(g, 'a[href="/en/terms#sid"]')).not.toBeNull();
    expect(sidRoadGateHtml("de", "A7", [])).toBe("");
    expect(sidRoadGateHtml("de", "B7", ["sid:1"])).toBe("");
  });
});

describe("#707: the click script", () => {
  it("is shipped minified, asks only /fragment/sid, keeps no cookie and no other store, waits at most two seconds", () => {
    expect(INLINE_SCRIPTS.sid).toContain("/fragment/sid");
    expect(INLINE_SCRIPTS.sid).toContain("sid-figures");
    // api #111 K2 with #54 AC4: a read that failed after the acceptance is said in ONE quiet line of the card, the
    // gate's own words (22 languages), put in the output the loading line uses; no alert, no banner, no error class
    expect(SID_JS).toContain(`out.getAttribute("data-sid-unread")`);
    expect(INLINE_SCRIPTS.sid).toContain("data-sid-unread");
    for (const lang of LANGS) expect(sidGateHtml(lang, AT, ["sid:1"]), lang).toContain(` data-sid-unread="${BLOCKS_COPY[lang].sid.unread}"`);
    expect(sidGateHtml("de", AT, ["sid:1"])).not.toMatch(/role="alert"|data-sid-error|class="[^"]*error/u);
    expect(SID_JS).not.toMatch(/role|alert\(|data-sid-error/u);
    expect(SID_JS).not.toMatch(/sessionStorage|indexedDB|document\.cookie|sendBeacon/);
    expect(SID_JS).toContain(`setTimeout(function () { ctl.abort(); }, ${String(SID_DEADLINE_MS)})`);
  });
});
