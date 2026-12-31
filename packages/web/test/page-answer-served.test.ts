/**
 * The answer of every kind of object page in every state (`lib/page-answer.ts`), through Astro itself: the built site
 * behind its own node adapter, asked over loopback HTTP with the raw address on the wire, on the API mock. One row per
 * kind of the registry: its page, an address that moved, one that ended, one nobody knows, one that is malformed, one
 * with a slash at its end, and every way an API can say nothing about it. A verified crawler's held copy goes only with
 * the API's own word that the address holds no page any more.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, get, type IncomingHttpHeaders, type RequestListener } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { all, first, text } from "@viafrei/design/testing";
import { DEGRADED_HEADER } from "../src/lib/degraded.js";
import { OBJECT_KINDS, type ObjectKind } from "../src/lib/page-answer.js";
import { CORPUS_CRAWLERS } from "../src/site/crawlers.js";
import { robotsTxt } from "../src/site/discovery.js";
import { VERIFIED_BOT_HEADER } from "../src/overload/verified-class.js";
import { startApiMockServer } from "./api-mock-server.js";
import { exampleOf, problem, RELEASE_A, snapshotOf, type MockReply } from "./api-mock.js";
import { catalogueOf } from "./place-api-fake.js";
import { TOWN_LISTS } from "./town-energy-api.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SITE = "stromwerk-fulda-ladeweg";
const MOVED = "neuwerk-fulda-ladeweg";
const CHARGING = `/de/charging/${SITE}`;
const PLACE = "/de/place/koeln";
const ROAD = "/de/road/b51";
const STATION = "/de/station/koeln-hbf";
const STOP = `${STATION}/stop/de-05315-11212`;
const EXIT = "/de/autobahn/a3/exit-115-passau-nord";

type Ex = { data: Record<string, unknown>; meta: Record<string, unknown> };
type Respond = Readonly<Record<string, (url: URL) => MockReply>>;
/** An answer under `slug`, as the API gives it under any address it had; with `page`, the API's own word on the address (`meta.page`). */
const under = (e: Ex | undefined, slug: string, page?: Record<string, unknown>) => (): MockReply => {
  if (e === undefined) throw new Error("no recorded example");
  return { status: 200, body: { ...e, data: { ...e.data, slug }, meta: { ...e.meta, ...(page === undefined ? {} : { page }) } } };
};
const recorded = (op: string) => snapshotOf<Ex>(op) ?? exampleOf<Ex>(op);
/**
 * SYNTHETIC: the recorded register of three roads, the A3 with two junctions, the A320 and the A640, which have none: the
 * API leaves an empty `exits` out of the row (`omitempty`). `exitsOf`: as an answer gone wrong gives them; `rows`: the rows left of a road's own answer.
 */
const register = (exitsOf = (own: unknown): unknown => own, rows = (road: string): boolean => road !== "") => (url: URL): MockReply => {
  const l = snapshotOf<{ data: Record<string, unknown>[] }>("listMotorways")!;
  const passau = [["115", "AS Passau-Nord", 48.6], ["116", "AS Passau-Mitte", 48.57]].map(([no, name, lat], order) => ({ id: `58:1:${String(no)}`, number: no, name, kind: "junction", state: "09", lat, lon: 13.4, km: order * 4, order }));
  return { status: 200, body: { ...l, data: ([["A3", passau], ["A320", undefined], ["A640", undefined]] as const).filter(([road]) => url.searchParams.get("road") === null || (url.searchParams.get("road") === road && rows(road))).map(([road, exits]) => ({ ...l.data[0], road, name: road, exits: exitsOf(exits) })) } };
};
/** The recorded reports of the A3; no other road has one. */
const conditions = (url: URL): MockReply => {
  const c = recorded("getMotorwayConditions")!;
  return { status: 200, body: url.pathname.includes("/A3/") ? c : { ...c, data: { ...c.data, situations: [] } } };
};
/** The API where every page of the table stands. */
const GOOD: Respond = { getChargingSite: under(recorded("getChargingSite"), SITE), getFuelStation: under(recorded("getFuelStation"), SITE), listMotorways: register(), getMotorwayConditions: conditions, ...TOWN_LISTS, listCatalogue: catalogueOf([["koeln", "Köln", "05315000"], ["frankfurt-am-main", "Frankfurt am Main", "06412000"], ["frankfurt-oder", "Frankfurt (Oder)", "12053000"]]) };

/**
 * One row per kind: its page's address; `op`, the read that decides it (absent: the road and Land numbers and names the
 * site knows by itself, which no read can end); an address that moved with where to; one no page has; a malformed one.
 */
type Row = { readonly page: string; readonly op?: string; readonly moved: readonly (readonly [from: string, to: string])[]; readonly unknown: string; readonly malformed: string; /** Where no one read decides the page: the one that says the address holds nothing. */ readonly denies?: string };
const KINDS: Readonly<Record<ObjectKind, Row>> = {
  station: { page: STATION, op: "getStationPage", moved: [["/de/station/K%C3%B6ln-Hbf", STATION]], unknown: "/de/station/nirgendwo-hbf", malformed: "/de/station/%2D" },
  stop: { page: STOP, op: "getStationPage", moved: [["/de/station/Koeln-Hbf/stop/de-05315-11212", STOP]], unknown: `${STATION}/stop/de-05315-99999`, malformed: `${STATION}/stop/x` },
  place: { page: PLACE, op: "getPlaceOverview", moved: [], unknown: "/de/place/nirgendwo", malformed: "/de/place/09999999-nirgendwo" },
  townFuel: { page: `${PLACE}/fuel`, moved: [], unknown: "/de/place/nirgendwo/fuel", malformed: "/de/place/09999999-nirgendwo/fuel", denies: "getPlaceOverview" },
  townCharging: { page: `${PLACE}/charging`, moved: [], unknown: "/de/place/nirgendwo/charging", malformed: "/de/place/09999999-nirgendwo/charging", denies: "getPlaceOverview" },
  charging: { page: CHARGING, op: "getChargingSite", moved: [], unknown: "/de/charging/nobody-nowhere", malformed: "/de/charging/No%20Slug" },
  fuel: { page: `/de/fuel/${SITE}`, op: "getFuelStation", moved: [], unknown: "/de/fuel/nobody-nowhere", malformed: "/de/fuel/No%20Slug" },
  road: { page: ROAD, op: "listRoadSituations", moved: [["/de/road/B51", ROAD]], unknown: "/de/road/b9999", malformed: "/de/road/k12" },
  motorway: { page: "/de/autobahn/a3", moved: [["/de/autobahn/A3", "/de/autobahn/a3"], ["/de/autobahn/bab3", "/de/autobahn/a3"]], unknown: "/de/autobahn/a999", malformed: "/de/autobahn/koeln" },
  exit: { page: EXIT, moved: [["/de/autobahn/A3/exit-115-passau-nord", EXIT]], unknown: "/de/autobahn/a3/exit-999-nirgendwo", malformed: "/de/autobahn/a3/x/y/z" },
  state: { page: "/de/state/nordrhein-westfalen", moved: [["/de/state/nw", "/de/state/nordrhein-westfalen"]], unknown: "/de/state/nirgendwo", malformed: "/de/state/x%20y" },
};
/** The addresses of before #892 that only a read can lead on, with where to. */
const OLD: readonly (readonly [from: string, to: string])[] = [
  ["/de/ort/K%C3%B6ln", PLACE],
  ["/de/ort/05315000-koeln", PLACE],
  ["/de/place/05315000-koeln", PLACE],
  ["/de/motorway/a3?from=115&to=115", EXIT],
  ["/de/autobahn/a3?from=115&to=115", EXIT],
];
const rows = Object.entries(KINDS) as [ObjectKind, Row][];
/** The kinds whose pages the API can rename, with the path under another slug. */
const RENAMED = rows.filter(([k]) => ["station", "stop", "place", "charging", "fuel"].includes(k));

const closing: (() => Promise<unknown>)[] = [];
let origin = "";
const saved = process.env["VIAFREI_API_URL"];

/** The API every next request reads: a new origin, so nothing an earlier one answered is held for it (`siteApiCache`). */
async function api(more: Respond = {}): Promise<void> {
  const m = await startApiMockServer({ offered: RELEASE_A, fields: "all", respond: { ...GOOD, ...more } });
  closing.push(m.close);
  process.env["VIAFREI_API_URL"] = m.url;
}
/** An origin that answers every read alike, or never. */
async function every(answer: RequestListener): Promise<void> {
  const o = createServer(answer);
  await new Promise<void>((ok) => o.listen(0, "127.0.0.1", ok));
  closing.push(() => new Promise((ok) => (o.closeAllConnections(), o.close(ok))));
  process.env["VIAFREI_API_URL"] = `http://127.0.0.1:${String((o.address() as AddressInfo).port)}`;
}
const says = (status: number, type: string, body: string): RequestListener => (_q, r) => void r.writeHead(status, { "content-type": type, connection: "close" }).end(body);
const HTML = "text/html";
const JSON_PROBLEM = "application/problem+json";
/** Every way an API can say nothing about an address. */
const SILENT: Readonly<Record<string, RequestListener>> = {
  "no answer in time": () => undefined,
  "a 500": says(500, JSON_PROBLEM, '{"type":"https://api.viafrei.de/problems/internal","status":500}'),
  "a 429": says(429, JSON_PROBLEM, '{"type":"https://api.viafrei.de/problems/too-many-requests","status":429}'),
  "a 503": says(503, JSON_PROBLEM, '{"type":"https://api.viafrei.de/problems/not-ready","status":503}'),
  "a 404 that is not the API's": says(404, HTML, "<h1>error</h1>"),
  "a 410 that is not the API's": says(410, HTML, "<h1>error</h1>"),
  "an operation switched off": says(404, JSON_PROBLEM, '{"type":"https://api.viafrei.de/problems/feature-disabled","status":404}'),
  "a body that cannot be read": says(200, "application/json", "<h1>half"),
};
const down = (): Promise<void> => every(SILENT["a 503"]!);

/** One request with `path` as it is on the wire, a verified crawler's or a person's; the answer read to its end. */
type Got = { readonly status: number; readonly degraded: boolean; readonly headers: IncomingHttpHeaders; readonly html: string };
const fetched = (path: string, who: "crawler" | "person" = "crawler"): Promise<Got> =>
  new Promise((ok, fail) => {
    const u = new URL(origin);
    const headers = who === "crawler" ? { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", [VERIFIED_BOT_HEADER]: "1" } : { "user-agent": "Mozilla/5.0", "accept-language": "de" };
    get({ host: u.hostname, port: u.port, path, headers, agent: false }, (r) => {
      const parts: Buffer[] = [];
      r.on("data", (c: Buffer) => void parts.push(c));
      r.on("end", () => ok({ status: r.statusCode ?? 0, degraded: r.headers[DEGRADED_HEADER.toLowerCase()] !== undefined, headers: r.headers, html: Buffer.concat(parts).toString("utf8") }));
      r.on("error", fail);
    }).on("error", fail);
  });
const ask = async (path: string, who: "crawler" | "person" = "crawler"): Promise<Pick<Got, "status" | "degraded">> => {
  const { status, degraded } = await fetched(path, who);
  return { status, degraded };
};
/** Whether the page's copy is held: with the API down, a verified crawler gets it, else the 503. */
const held = async (path: string): Promise<boolean> => {
  await down();
  const a = await ask(path);
  expect([200, 503], path).toContain(a.status);
  expect(a.status === 503 || a.degraded, "a 200 of an API that is down is the copy").toBe(true);
  return a.status === 200;
};
const hold = async (path: string): Promise<void> => {
  await api();
  expect(await ask(path), path).toEqual({ status: 200, degraded: false });
  expect(await held(path), `${path} is held`).toBe(true);
};

beforeAll(async () => {
  // the site as it is released: `astro build` into a directory of its own, then the entry's request handler
  const out = mkdtempSync(join(tmpdir(), "vf-page-gone-"));
  closing.push(() => Promise.resolve(rmSync(out, { recursive: true, force: true })));
  const astro = join(dirname(createRequire(import.meta.url).resolve("astro/package.json")), "bin/astro.mjs");
  // without the test run's own marks: Astro and Vite read them
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("VITEST") && k !== "NODE_ENV"));
  await promisify(execFile)(process.execPath, [astro, "build", "--outDir", out], { cwd: ROOT, env: { ...env, ASTRO_TELEMETRY_DISABLED: "1" } });
  vi.stubEnv("ASTRO_NODE_AUTOSTART", "disabled");
  // permits enough that no read queues behind those an API left without an answer: a queue is a busy server, asked last
  vi.stubEnv("VIAFREI_API_MAX_IN_FLIGHT", "40");
  await api();
  const { handler } = (await import(/* @vite-ignore */ pathToFileURL(join(out, "server/entry.mjs")).href)) as { handler: RequestListener };
  const server = createServer(handler);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  closing.push(() => new Promise((ok) => server.close(ok)));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}, 180_000);

afterAll(async () => {
  for (const close of closing.reverse()) await close();
  vi.unstubAllEnvs();
  if (saved === undefined) delete process.env["VIAFREI_API_URL"];
  else process.env["VIAFREI_API_URL"] = saved;
});

const codeShown = (html: string): string | null => {
  const e = first(html, ".notfound__code");
  return e === null ? null : text(e);
};

describe("every kind of object page, in every state", () => {
  it("each kind of the registry stands on its own row, each row at the address its registry entry names", () => {
    expect(Object.keys(KINDS).sort()).toEqual(Object.keys(OBJECT_KINDS).sort());
  });

  it("current: 200 at its address; with a slash at its end the 301 to it, the query kept, one step and no longer than a day", async () => {
    await api();
    for (const [kind, { page }] of rows) {
      const { status, degraded, html } = await fetched(page, "person");
      expect({ status, degraded }, kind).toEqual({ status: 200, degraded: false });
      // a held copy of an earlier day is dated where this element begins (`lib/page-held.ts`)
      expect(all(html, "main").map((m) => m.attrs), kind).toEqual([{ id: "main" }]);
      // a road's own page knows its keys, and any other query is its bare address
      for (const q of ["", kind === "motorway" ? "?find=Passau" : "?utm_source=x"]) {
        const r = await fetched(`${page}/${q}`, "person");
        expect([r.status, r.headers.location, r.headers["cache-control"], r.html], `${kind} ${q}`).toEqual([301, `${page}${q}`, "public, max-age=86400", ""]);
      }
    }
  }, 120_000);

  it("moved: 301 in one step, for another spelling and for a slug the API answers under another one, by its data or by its own word", async () => {
    await api();
    for (const [kind, { moved }] of rows) for (const [from, to] of moved) {
      const r = await fetched(from, "person");
      expect([r.status, r.headers.location, r.headers["cache-control"]], `${kind} ${from}`).toEqual([301, to, "public, max-age=86400"]);
    }
    for (const [kind, { page, op }] of RENAMED) {
      await api({ [op!]: under(recorded(op!), MOVED, { state: "moved", slug: MOVED, lastReportedAt: null }) });
      const r = await fetched(page, "person");
      expect([r.status, r.headers.location], kind).toEqual([301, page.replace(SITE, MOVED).replace("koeln-hbf", MOVED).replace("/koeln", `/${MOVED}`)]);
    }
    await api({ getChargingSite: under(recorded("getChargingSite"), MOVED) });
    expect((await fetched(CHARGING, "person")).headers.location).toBe(`/de/charging/${MOVED}`);
  }, 120_000);

  it("moved, told by the address alone (`data: null`, as a former address of a filling station is answered): the same 301 for every kind", async () => {
    for (const [kind, { page, op }] of RENAMED) {
      const e = recorded(op!)!;
      await api({ [op!]: () => ({ status: 200, body: { ...e, data: null, meta: { ...e.meta, page: { state: "moved", slug: MOVED, lastReportedAt: null } } } }) });
      const r = await fetched(page, "person");
      expect([r.status, r.headers.location, r.html], kind).toEqual([301, page.replace(SITE, MOVED).replace("koeln-hbf", MOVED).replace("/koeln", `/${MOVED}`), ""]);
    }
  }, 120_000);

  it("a former address of a filling station keeps the rules of a fuel page: closed to corpus crawlers, nothing of the station in its answer, never held; the page it leads to is kept out of every archive", async () => {
    const e = recorded("getFuelStation")!;
    const former = KINDS.fuel.page;
    await api({ getFuelStation: (url) => (url.pathname.endsWith(`/${MOVED}`) ? under(e, MOVED)() : { status: 200, body: { data: null, meta: { ...e.meta, page: { state: "moved", slug: MOVED, lastReportedAt: null } } } }) });
    const old = await fetched(former);
    expect([old.status, old.headers.location, old.html]).toEqual([301, `/de/fuel/${MOVED}`, ""]);
    const now = await fetched(`/de/fuel/${MOVED}`);
    expect(now.status).toBe(200);
    expect(all(now.html, 'meta[name="robots"]').map((m) => m.attrs["content"])).toEqual([expect.stringContaining("noarchive")]);
    expect(now.html).not.toMatch(/"(?:price|priceSpecification|offers|makesOffer)"/u);
    const txt = robotsTxt();
    for (const c of CORPUS_CRAWLERS) {
      const closed = txt.split(`User-agent: ${c}\n`)[1]!.split("\n\n")[0]!.split("\n").filter((l) => l.startsWith("Disallow: ")).map((l) => l.slice("Disallow: ".length));
      expect(closed.some((d) => d !== "" && former.startsWith(d)), c).toBe(true);
    }
    await api({ getFuelStation: () => problem(410, "gone") });
    const closed = await fetched(former);
    expect(closed.status).toBe(410);
    expect(closed.html).not.toMatch(new RegExp(`GasStation|${SITE}`, "u"));
    await down();
    expect((await ask(former)).status).toBe(503);
  });

  it("another spelling of a renamed station is one step to its page, and of an unknown one the 404 at once", async () => {
    await api({ getStationPage: under(recorded("getStationPage"), MOVED, { state: "moved", slug: MOVED, lastReportedAt: null }) });
    expect((await fetched("/de/station/Koeln-Hbf", "person")).headers.location).toBe(`/de/station/${MOVED}`);
    await api({ getStationPage: () => problem(404, "not-found") });
    expect(await ask("/de/station/Koeln-Hbf", "person")).toEqual({ status: 404, degraded: false });
  });

  it("ended: the API's 410 is the 410 page in the address's language, kept by nobody, not kept from an index by a mark", async () => {
    for (const [kind, { page, op }] of rows) {
      if (op === undefined) continue;
      await api({ [op]: () => problem(410, "gone") });
      const r = await fetched(page.replace("/de/", "/en/"), "person");
      expect([r.status, r.headers["cache-control"], codeShown(r.html), first(r.html, "html")?.attrs["lang"]], kind).toEqual([410, "no-store", "410", "en"]);
      expect(r.html, kind).not.toContain('name="robots"');
    }
  }, 120_000);

  it("unknown and malformed: the 404 page; an unknown motorway or exit says so and leads on, never a redirect", async () => {
    for (const [kind, row] of rows) {
      // what the site cannot know by itself the API says
      const denies = row.denies ?? (kind === "stop" ? undefined : row.op);
      await api(denies === undefined ? {} : { [denies]: () => problem(404, "not-found") });
      for (const address of [row.unknown, row.malformed]) {
        const r = await fetched(address, "person");
        expect([r.status, r.headers.location, r.headers["cache-control"], codeShown(r.html)], `${kind} ${address}`).toEqual([404, undefined, "no-store", "404"]);
      }
    }
    await api();
    const near = async (address: string): Promise<unknown> => {
      const { html } = await fetched(address, "person");
      return [text(first(html, "h1")!), all(html, ".notfound__choices a").map((a) => [a.attrs["href"], text(a)])];
    };
    expect(await near("/de/autobahn/a999")).toEqual(["Diese Autobahn gibt es nicht", [["/de/autobahn", "Alle Autobahnen"]]]);
    expect(await near("/en/autobahn/a3/exit-999-nirgendwo")).toEqual(["This exit does not exist", [["/en/autobahn/a3", "A3"]]]);
  }, 120_000);

  it.each<[string, Respond]>([
    ["its row without exits, as the API writes an empty list", {}],
    ["its row with an empty list", { listMotorways: register((own) => own ?? []) }],
    ["no row of its own", { listMotorways: register((own) => own, (road) => road === "A3") }],
  ])("a motorway without a junction (%s): its page stands, an exit or a stretch of it is unknown, an old direction link or the form leads to its page", async (_, more) => {
    await api(more);
    for (const road of ["/de/autobahn/a320", "/de/autobahn/a640"]) {
      expect(await ask(road, "person"), road).toEqual({ status: 200, degraded: false });
      for (const part of [`${road}/exit-1-nirgendwo`, `${road}/eins-to-zwei`, `${road}/towards-zwei`]) {
        const r = await fetched(part, "person");
        expect([r.status, all(r.html, ".notfound__choices a").map((a) => a.attrs["href"])], part).toEqual([404, [road]]);
      }
      // a pre-#892 direction link has the road's page alone to lead to, under either word
      for (const old of [`${road}?dir=pos`, `${road}?dir=neg`, `${road.replace("autobahn", "motorway")}?dir=pos`]) {
        const r = await fetched(old, "person");
        expect([r.status, r.headers.location], old).toEqual([301, road]);
      }
      const form = await fetched(`${road}?from=&to=&dir=pos`, "person");
      expect([form.status, form.headers.location], road).toEqual([303, road]);
    }
  }, 60_000);

  it("a motorway whose junctions nobody can tell: a register without one, or a read that failed, denies no part of it and leads nowhere", async () => {
    const parts = ["/de/autobahn/a320/exit-1-nirgendwo", "/de/autobahn/a320/eins-to-zwei", EXIT, "/de/motorway/a320?dir=pos", "/de/autobahn/a640?dir=neg"];
    const failed = (): MockReply => problem(503, "upstream-unavailable");
    for (const listMotorways of [register(() => []), register(() => undefined), failed]) {
      await api({ listMotorways });
      for (const part of parts) expect((await fetched(part, "person")).status, part).toBe(503);
    }
  }, 60_000);

  for (const [what, answer] of Object.entries(SILENT)) {
    it(`untold (${what}): the 503 with Retry-After, a person's with the page that asks again, never a 404 or a 410`, async () => {
      await every(answer);
      const written = vi.spyOn(process.stderr, "write");
      const began = performance.now();
      const got = await Promise.all(rows.map(async ([kind, { page }]) => [kind, await fetched(`${page}?a=1`, "person")] as const));
      // an API that is overloaded while nothing waits here: each page's own reads end with its two seconds and tell it
      expect(performance.now() - began).toBeLessThan(4000);
      expect(written.mock.calls.filter(([l]) => String(l).includes('"page_busy"'))).toEqual([]);
      written.mockRestore();
      for (const [kind, r] of got) {
        expect([r.status, r.headers["retry-after"], r.headers["cache-control"], r.headers["x-robots-tag"], r.degraded], kind).toEqual([503, "60", "no-store", "noindex", true]);
        expect(first(r.html, 'meta[http-equiv="refresh"]')?.attrs["content"], kind).toContain("vf_wait=1");
      }
      // an old address that needs a read says the same, at itself; one that needs none still leads on
      for (const [from] of OLD) {
        const r = await fetched(from, "person");
        expect([r.status, r.headers.location, r.headers["cache-control"], r.headers["retry-after"]], from).toEqual([503, undefined, "no-store", "60"]);
        expect(first(r.html, 'meta[http-equiv="refresh"]')?.attrs["content"], from).toContain(from.split("?")[0]);
      }
      for (const [from, to] of [["/de/ort/koeln", PLACE], ["/de/motorway/a3", "/de/autobahn/a3"], ["/de/motorway/a999", "/de/autobahn"]] as const) {
        const r = await fetched(from, "person");
        expect([r.status, r.headers.location], from).toEqual([301, to]);
      }
    }, 60_000);
  }

  it("an address of before #892: one 301 to its page; a name several places have, or none has, is told at that address, never by a 301 to a 404", async () => {
    await api();
    for (const [from, to] of OLD) {
      const r = await fetched(from, "person");
      expect([r.status, r.headers.location], from).toEqual([301, to]);
    }
    for (const [from, near] of [["/de/ort/Frankfurt", ["/de/place/frankfurt-am-main", "/de/place/frankfurt-oder"]], ["/de/ort/Nirgend%20Wo", []], ["/de/ort/09999999-x", []]] as const) {
      const r = await fetched(from, "person");
      expect([r.status, r.headers.location, r.headers["cache-control"], codeShown(r.html)], from).toEqual([404, undefined, "no-store", "404"]);
      expect(all(r.html, ".notfound__choices a").map((a) => a.attrs["href"]), from).toEqual(near);
      expect(r.headers["content-security-policy"], from).toBeDefined();
    }
  });

  it("not reported for less than the wait: the page with the last facts, saying since when; nothing of it while its source lists it", async () => {
    for (const [kind, { page, op }] of RENAMED) {
      const slug = page.split("/")[3]!;
      const said = async (at: string | null): Promise<string | undefined> => {
        await api({ [op!]: under(recorded(op!), slug, { state: "current", slug, lastReportedAt: at }) });
        const r = await fetched(page, "person");
        expect(r.status, kind).toBe(200);
        const p = first(r.html, "#last-reported");
        return p === null ? undefined : text(p);
      };
      // the Berlin day
      expect(await said("2026-12-13T23:30:00Z"), kind).toBe("Nicht mehr gemeldet seit dem 14. Dezember 2026. Gezeigt wird der letzte bekannte Stand.");
      expect(await said(null), kind).toBeUndefined();
    }
  }, 120_000);

  it("a fuel station not reported: its name, address and point under the notice, with no price, state, hours, graph or script, and the source's line and note on the page", async () => {
    const { page } = KINDS.fuel;
    const e = recorded("getFuelStation");
    const note = "Hinweis zu den Kraftstoffpreisdaten (MTS-K)";
    const read = async (at: string | null): Promise<string> => {
      await api({ getFuelStation: under(e, SITE, { state: "current", slug: SITE, lastReportedAt: at }) });
      const r = await fetched(page, "person");
      expect(r.status).toBe(200);
      return r.html;
    };
    // the recorded station is open around the clock and has prices: while it is reported, its page says so
    const before = await read(null);
    for (const held of ["energypage__prices", "GasStation", "Rund um die Uhr", "/fragment/fuel-station"]) expect(before, held).toContain(held);
    const html = await read("2026-12-13T23:30:00Z");
    expect(html).not.toMatch(/class="energypage__prices|GasStation|ld\+json|Rund um die Uhr|\/fragment\/fuel-station|1,71|data-station=/u);
    expect(text(first(html, "h1")!)).toContain("Beispiel-Tankstelle 1");
    expect(html.indexOf('id="last-reported"')).toBeGreaterThan(html.indexOf("<h1"));
    expect(html.indexOf('id="last-reported"')).toBeLessThan(html.indexOf('id="page-first"'));
    expect(text(first(html, "p.pagelead")!)).toContain("Beispielweg 1, 50000 Beispielstadt");
    expect(first(html, 'meta[name="description"]')?.attrs["content"]).toContain("Nicht mehr gemeldet seit dem 14. Dezember 2026.");
    expect(first(html, 'meta[name="robots"]')?.attrs["content"]).toBe("noarchive");
    const sources = text(first(html, "#energypage .sources__list")!);
    expect(sources).toContain("MTS-K, CC BY 4.0");
    expect(sources.split(note)).toHaveLength(2);
    // the prices' fragment for a person: no price, and no wait for one
    const asked = await fetch(`${origin}/fragment/fuel-station?station=${SITE}&lang=de`, { headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36", "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" } });
    const block = await asked.text();
    expect([asked.status, block.includes("kein aktueller Preis")]).toEqual([200, true]);
    expect(block).not.toMatch(/\d,\d{2}|data-vf-refill/u);
  }, 60_000);
});

describe("nobody can empty the held pages with a misspelt address", () => {
  for (const good of [CHARGING, PLACE, ROAD, STATION, STOP]) {
    it(`${good} with an encoded backslash, tab, line break or double encoding at its end: the good copy stays`, async () => {
      await hold(good);
      await api();
      for (const end of ["%5C", "%09", "%0A", "%0D", "%255C", "%5C%5C", "/%5C", "%20"]) await ask(`${good}${end}`, "person");
      expect(await held(good)).toBe(true);
    }, 60_000);
  }
});

describe("a copy held for a verified crawler", () => {
  it("of a motorway stays when anybody sends its form, whatever the fields name", async () => {
    const road = KINDS.motorway.page;
    for (const fields of ["?from=eins&to=zwei", "?dir=pos&from=&to=", "?dir=neg&from=&to="]) {
      await hold(road);
      await api();
      expect((await ask(`${road}${fields}`, "person")).status, fields).toBe(303);
      expect(await held(road), fields).toBe(true);
    }
  }, 60_000);

  it("goes with the API's own word that the address holds no page any more, whoever was told", async () => {
    for (const [kind, { page, op }] of rows) {
      if (op === undefined || kind === "fuel") continue;
      for (const [status, name] of [[410, "gone"], [404, "not-found"]] as const) {
        await hold(page);
        await api({ [op]: () => problem(status, name) });
        expect((await ask(page, "person")).status, kind).toBe(status);
        expect(await held(page), `${kind} ${name}`).toBe(false);
      }
    }
    await hold(CHARGING);
    await api({ getChargingSite: under(recorded("getChargingSite"), MOVED) });
    expect((await ask(CHARGING, "person")).status).toBe(301);
    expect(await held(CHARGING)).toBe(false);
  }, 180_000);

  it("stays through every answer that is no word on the page, and is what the crawler gets", async () => {
    await hold(CHARGING);
    for (const [what, answer] of Object.entries(SILENT)) {
      await every(answer);
      expect(await ask(CHARGING, "person"), what).toEqual({ status: 503, degraded: true });
      expect(await ask(CHARGING), what).toEqual({ status: 200, degraded: true });
    }
  }, 120_000);

  it("fuel is held by nobody: the crawler's 503 is the bare one", async () => {
    await api();
    await ask(KINDS.fuel.page);
    await down();
    const r = await fetched(KINDS.fuel.page);
    expect([r.status, r.headers["retry-after"], r.html]).toEqual([503, "60", ""]);
  });
});

// the last of this file: a site that was busy closes at once for a while
describe("a busy server", () => {
  it("starts no object page for anybody and says when to come back; a verified crawler gets its held copy, and a page without a read is served", async () => {
    await api();
    const crawler = { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", [VERIFIED_BOT_HEADER]: "1" };
    const get = async (path: string, headers: Record<string, string>) => {
      const r = await fetch(`${origin}${path}`, { headers, redirect: "manual" });
      return { status: r.status, retryAfter: r.headers.get("retry-after"), html: await r.text() };
    };
    const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
    expect((await get(STATION, crawler)).status).toBe(200);
    // an API that stopped answering, and more pages at once than there are permits: their own reads wait
    await every(SILENT["no answer in time"]!);
    const rush: ReturnType<typeof get>[] = [];
    // in groups: a listening socket takes about a hundred new connections at one moment
    for (let i = 0; i < 160; i++) {
      if (i % 40 === 0) await new Promise((ok) => setTimeout(ok, 20));
      rush.push(get(`/de/charging/nobody-${String(i)}`, { "user-agent": "curl/8.0" }));
    }
    // before a second is over none of those has run out of its time: a 503 now is the gate's
    const noise = vi.spyOn(process.stderr, "write");
    await vi.waitFor(async () => {
      rush.push(get(PLACE, { "user-agent": "curl/8.0" }));
      await new Promise((ok) => setTimeout(ok, 50));
      expect(noise.mock.calls.some(([l]) => String(l).includes('"busyBy":"page"'))).toBe(true);
    }, { timeout: 5000, interval: 50 });
    noise.mockRestore();
    for (const { page } of Object.values(KINDS)) {
      const person = await get(page, { "user-agent": BROWSER });
      expect(person.status, page).toBe(503);
      expect(Number(person.retryAfter), page).toBeGreaterThanOrEqual(5);
      expect(person.html, page).toContain(`http-equiv="refresh" content="${String(person.retryAfter)};`);
    }
    expect((await get(STATION, crawler)).status).toBe(200);
    expect((await get(KINDS.fuel.page, crawler)).status, "fuel is held by nobody").toBe(503);
    expect((await get("/de/connect", { "user-agent": "curl/8.0" })).status).toBe(200);
    // a search would read the API: its page says so, for everybody; the box alone reads nothing
    const written = vi.spyOn(process.stderr, "write");
    const search = await get("/de/search?q=K%C3%B6ln", { "user-agent": BROWSER });
    const said = written.mock.calls.map(([l]) => String(l)).filter((l) => l.includes('"/:lang/search"')).map((l) => (JSON.parse(l) as { kind: string }).kind);
    written.mockRestore();
    // it does not ask for itself again, and no line says that it does
    expect(first(search.html, 'meta[http-equiv="refresh"]')).toBeNull();
    expect(said).toEqual(["page_busy", "route_5xx"]);
    expect([search.status, Number(search.retryAfter) >= 5, text(first(search.html, ".ss-none__say")!)]).toEqual([503, true, "Die Suche ist gerade nicht verfügbar. Bitte gleich noch einmal versuchen."]);
    expect((await get("/de/search", { "user-agent": "Mozilla/5.0" })).status).toBe(200);
    expect(new Set((await Promise.all(rush)).map((r) => r.status))).toEqual(new Set([503]));
  });
});
