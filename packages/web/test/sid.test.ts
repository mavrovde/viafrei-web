/**
 * #707 — the web third of the key test, on viafrei-api (row #32): the public route `/fragment/sid` passes a SID figure
 * on only for the visitor's click, and the click script stores nothing.
 *
 *  - GET (and every other method) is a 405; a request without the click's token, or with a stale version, is a 403 and
 *    the API is NOT asked; a malformed request is a 400, not asked either;
 *  - with the token, `/v1/parking-options` is read once at the card's point with `accept_terms` (the token as the API's
 *    `meta.terms` names it), and the asked sites' figures, the notice and their source lines are answered,
 *    `private, no-store`, `noindex`; a failed or refused read is a 502;
 *  - the lorry card of a place carries the gate (no figure) where the API withholds one; the script holds no storage
 *    call and asks only `/fragment/sid`.
 */
import { first } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { carriesSid, SID_ACCEPT, SID_DEADLINE_MS, SID_JS, SID_ROUTE, sidGateHtml, sidRoadGateHtml, sidRoute } from "../src/lib/sid.js";
import { createApiCache } from "../src/api/cache.js";
import { API_BASE, createApiMock, problem, snapshotOf, type MockReply } from "./api-mock.js";

const AT = "50.940000,6.957500";
type Row = Record<string, unknown>;
const recorded = snapshotOf<{ data: Row[]; meta: Record<string, unknown> }>("listParkingOptions")!;
const SID_FAMILY = "toll_collect_sid";
const site = (id: string, name: string, occupancy: Row | null, termsRequired: boolean): Row => ({ ...recorded.data[0], id, name, kind: "truck", sourceFamily: SID_FAMILY, termsRequired, occupancy, distanceM: 900 });
const SID_CREDIT = { family: SID_FAMILY, domain: "parking", publisher: "Toll Collect GmbH", text: "Lkw-Stellplatzbelegung: Toll Collect GmbH, Stellplatz-Informationsdienst (SID) via Mobilithek", licence: "Nutzungsbedingungen", licenceUrl: "https://viafrei.de/terms#sid", shareAlike: false, termsUrl: "https://viafrei.de/terms#sid", sourceUrl: null };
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

  it("with the token: one read with accept_terms at the card's point, the asked sites' figures, the notice and the source line, never cached or indexed", async () => {
    const { m, o } = api();
    const r = await sidRoute(post({ at: AT, ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o);
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).toMatch(/^<div class="sid-figures"><ul class="pcard__list"><li>[^<]*<span translate="no">Rastplatz Sidfeld<\/span>[^]*987[^]*<\/li><\/ul><p class="tile__licence">[^]*<a href="\/terms#sid">Nutzungsbedingungen<\/a>/u);
    expect(body).not.toContain("Rastplatz Nord");
    expect(body).toContain("Stellplatz-Informationsdienst (SID)");
    expect(body).not.toContain("OpenStreetMap");
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(m.calls.map((c) => [c.operationId, c.url.searchParams.get("at"), c.url.searchParams.get("kind"), c.url.searchParams.get("accept_terms")])).toEqual([["listParkingOptions", AT, "truck", SID_ACCEPT]]);
    // the visitor's own read: never kept, a second click reads again
    await sidRoute(post({ at: AT, ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o);
    expect(m.calls.length).toBe(2);
  });

  it("a motorway's gate (road, no point): one read of listMotorwayParking with accept_terms, the asked sites' figures", async () => {
    const { m, o } = api();
    // the click script sends both attributes, the absent one as null
    const r = await sidRoute(post({ at: null, road: "A7", ids: "sid:4711", lang: "de", accept: SID_ACCEPT }), o);
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).toMatch(/^<div class="sid-figures"><ul class="pcard__list"><li>[^]*Rastplatz Sidfeld[^]*987[^]*<\/li><\/ul>/u);
    expect(body).not.toContain("Rastplatz Nord");
    expect(body).toContain("Stellplatz-Informationsdienst (SID)");
    expect(m.calls.map((c) => [c.operationId, c.url.pathname.endsWith("/v1/motorways/A7/parking-options"), c.url.searchParams.get("accept_terms")])).toEqual([["listMotorwayParking", true, SID_ACCEPT]]);
  });

  it("a site the API still withholds, or none asked of it, is the 'none' line, never a figure", async () => {
    const { o } = api((url) => {
      const a = answer(url) as { status: number; body: { data: Row[]; meta: Row } };
      return { status: 200, body: { ...a.body, data: a.body.data.map((x) => ({ ...x, termsRequired: true, occupancy: null })) } };
    });
    const body = await (await sidRoute(post({ at: AT, ids: "sid:4711", lang: "en", accept: SID_ACCEPT }), o)).text();
    expect(body).toMatch(/^<div class="sid-figures"><p class="pcard__note">[^<]+<\/p><p class="tile__licence">/u);
    expect(first(body, 'a[href="/en/terms#sid"]')).not.toBeNull();
  });

  it("a refused or failed read: 502 (the card's error line)", async () => {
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
  it("is shipped minified, asks only /fragment/sid, stores nothing, waits at most two seconds", () => {
    expect(INLINE_SCRIPTS.sid).toContain("/fragment/sid");
    expect(INLINE_SCRIPTS.sid).toContain("sid-figures");
    expect(SID_JS).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon/);
    expect(SID_JS).toContain(`setTimeout(function () { ctl.abort(); }, ${String(SID_DEADLINE_MS)})`);
    expect(carriesSid('<div class="sid-gate" data-sid-ids="1">')).toBe(true);
    expect(carriesSid("<div>")).toBe(false);
  });
});
