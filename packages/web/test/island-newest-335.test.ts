/**
 * THE rule of the place bar, "the newest choice wins, everything older is retired", as one table: what is on its way
 * when the visitor acts, what they do, what comes of it, and whether the older answer lands before or after it. What is
 * seen, stored, addressed and told follows from the choice alone, never from the older answer. Decided in
 * `src/location/island/cards.ts` (retire, rest, fallBack), `src/location/island/choose.ts`,
 * `src/location/island/locate.ts`, `src/location/island/start.ts`, `src/location/island/pill.ts` and
 * `src/location/island/state.ts`.
 */
import { describe, expect, it } from "vitest";
import { exact, GUESS, held, MONTH, visit, WORDS, type Reply, type Visit } from "./island-visit-335.js";

const BONN = { at: "ags:05314000", label: "Bonn", how: "manual", m: MONTH };
const AREA = { at: "pt:50.95,6.915", label: "Köln-Ehrenfeld", how: "browser", m: MONTH };
const HERE = exact(51.312345, 9.487654, 900);
const CELL = "pt:51.31,9.4875";
const [D, AWAY] = ["ags:05111000", "ags:09162000"];
const NAMES: Readonly<Record<string, string>> = { [BONN.at]: "Bonn", [AREA.at]: "Köln-Ehrenfeld", [CELL]: "Kassel", [D]: "Düsseldorf", [AWAY]: "München" };
const cards = (at: string): Reply => ({ body: `<section class="place" id="place-cards"><p>${NAMES[at]!}</p></section>`, headers: { "place-key": at, "place-label": encodeURIComponent(NAMES[at]!) } });

type Permission = "granted" | "prompt" | "denied";
/** A visit whose cards come when the test says so; the places in `ready` answer at once. */
async function open(kept: typeof BONN | null, ready: readonly string[], permission: Permission | Promise<Permission> = "prompt") {
  const waiting = new Map<string, (r: Reply) => Promise<void>>();
  const now = new Set(ready);
  const v = await visit({
    server: GUESS,
    permission,
    ...(kept === null ? {} : { kept }),
    // the server names its guess as the island does
    html: (h) => h.replace("wie vom Server", WORDS.approx).replace('id="other"', `id="away" href="?at=${AWAY}">München</a><a class="place-opt" id="other"`),
    reply: (ask) => {
      const at = String(ask.body["at"]);
      if (now.has(at)) return cards(at);
      const answer = held<Reply>();
      waiting.set(at, answer.give);
      return answer.given;
    },
  });
  return { v, now, land: async (at: string, good: boolean): Promise<void> => waiting.get(at)?.(good ? cards(at) : { status: 404 }) };
}
type Page = Awaited<ReturnType<typeof open>>;

const refuse = async (v: Visit, n: number): Promise<void> => {
  v.positions[n]!.no({ code: 1 });
  await v.settle();
};
const find = async (v: Visit, n: number): Promise<void> => {
  v.positions[n]!.ok(HERE);
  await v.settle();
};
/** Every time that may run out does. */
const wait = async (v: Visit): Promise<void> => {
  for (const ms of [v.config.holdMs, v.config.settleMs, v.config.giveUpMs]) await v.pass(ms);
};

/** What may be on its way, each with the ways it can end; an older pick is München, a position's cell is Kassel. */
const OLDER = {
  permission: ["granted", "prompt", "denied"],
  "the kept place's cards": ["good", "failed"],
  "a position": ["good", "refused"],
  "a position's cards": ["good", "failed"],
  "a pick's cards": ["good", "failed"],
  "a position, before the kept place was shown": ["good", "refused"],
  "a pick's cards, before the kept place was shown": ["good", "failed"],
} as const;
/** With these on their way the beginning is not over, and the kept place's cards were never seen. */
const EARLY: readonly string[] = ["permission", "the kept place's cards", "a position, before the kept place was shown", "a pick's cards, before the kept place was shown"];
type Older = keyof typeof OLDER;
const CHOICES = { pick: ["good", "failed", "late"], position: ["good", "failed", "refused", "late"], Germany: ["done"], forget: ["done"] } as const;
type Choice = keyof typeof CHOICES;
const PRESS: Readonly<Record<Choice, string>> = { pick: "other", position: "place-geo", Germany: "place-scope-de", forget: "place-forget" };

type Seen = { readonly cards: string; readonly pill: readonly (string | null)[]; readonly kept: string | null; readonly address: string; readonly told: string };
const BONN_SHOWN = { cards: "Bonn", pill: ["Bonn", WORDS.chosen], address: "" };
const SERVER = { cards: "the server's", pill: ["Vom Server", WORDS.approx], address: "" };

/** What the page comes to, from the choice, its end and the kept place alone. `begun`: the beginning was over, and told, before it. */
function expected(choice: Choice, end: string, kept: boolean, begun: boolean): Seen {
  const start = kept ? "saved" : "ip";
  const told = (source: string): string => (begun ? start : source);
  if (choice === "Germany") return { cards: "", pill: [kept ? "Bonn" : "Vom Server", WORDS.choose], kept: "germany", address: "?scope=de", told: told("none") };
  if (choice === "pick" && end === "good") return { cards: "Düsseldorf", pill: ["Düsseldorf", WORDS.chosen], kept: D, address: `?at=${D}`, told: told("manual") };
  if (choice === "position" && end === "good") return { cards: "Kassel", pill: ["Kassel", WORDS.exact], kept: CELL, address: "", told: told("browser") };
  // the cards the visitor has seen stay; what was held for the forgotten place is the server's
  if (choice === "forget") return { ...(kept && begun ? BONN_SHOWN : SERVER), kept: null, told: told("ip") };
  const back = kept ? { ...BONN_SHOWN, kept: BONN.at, told: start } : { ...SERVER, kept: null, told: start };
  if (end !== "late" || begun) return back;
  // nothing came in time: told by then as the server's; a position given up still goes back to the kept place
  return choice === "pick" ? { ...SERVER, kept: back.kept, told: "ip" } : { ...back, told: "ip" };
}

const seen = (v: Visit): Seen => {
  const kept = v.kept() as { readonly at: string; readonly how: string } | null;
  return {
    cards: v.find("from-server") !== null ? "the server's" : v.text("place-slot"),
    pill: v.pill().slice(0, 2),
    kept: kept?.how === "germany" ? "germany" : (kept?.at ?? null),
    address: decodeURIComponent(v.location.search),
    told: v
      .told("vf:location")
      .map((t) => String(t["source"]))
      .join(),
  };
};

/** Brings the page to where `older` is on its way; `older()` lands it. */
async function begin(older: Older, end: string, kept: boolean): Promise<Page & { readonly older: () => Promise<void> }> {
  const permission = held<Permission>();
  const own = older === "the kept place's cards";
  const p = await open(kept ? BONN : null, EARLY.includes(older) ? [] : [BONN.at], older === "permission" ? permission.given : "prompt");
  if (older === "permission") return { ...p, older: () => permission.give(end as Permission) };
  if (own) return { ...p, older: () => p.land(BONN.at, end === "good") };
  if (older.startsWith("a pick's cards")) {
    await p.v.fire("away");
    return { ...p, older: () => p.land(AWAY, end === "good") };
  }
  await p.v.fire("place-geo");
  if (older !== "a position's cards") return { ...p, older: () => (end === "good" ? find(p.v, 0) : refuse(p.v, 0)) };
  await find(p.v, 0);
  return { ...p, older: () => p.land(CELL, end === "good") };
}

/** The choice's own end; the kept place's cards come at once when it goes back to them. */
async function finish(p: Page, choice: Choice, end: string): Promise<void> {
  p.now.add(BONN.at);
  const last = p.v.positions.length - 1;
  if (end === "refused") return refuse(p.v, last);
  if (end === "late") return wait(p.v);
  if (end === "done") return;
  if (choice === "position") await find(p.v, last);
  await p.land(choice === "pick" ? D : CELL, end === "good");
}

const cells = (Object.keys(OLDER) as Older[]).flatMap((older) =>
  OLDER[older].flatMap((was) =>
    (Object.keys(CHOICES) as Choice[]).flatMap((choice) =>
      CHOICES[choice].flatMap((end) =>
        // the kept place's cards are only on their way with one kept; the older position's cards ARE the newer one's place
        (older.includes("the kept place") ? [true] : [true, false]).flatMap((kept) => [true, false].map((first) => ({ older, was, choice, end, kept, first }))),
      ),
    ),
  ),
);

describe("the newest choice wins, everything older is retired", () => {
  it.each(cells)("$older on its way ($was), then $choice ($end); Bonn kept: $kept; the older answer first: $first", async ({ older, was, choice, end, kept, first }) => {
    const p = await begin(older, was, kept);
    const { v } = p;
    await v.fire(PRESS[choice]);
    const usual = expected(choice, end, kept, !EARLY.includes(older));
    // a permission that turns out to be taken back takes a found position with it, also the one just found
    const want = choice === "position" && end === "good" && was === "denied" && !first ? { ...usual, kept: null } : usual;
    // what waits for nothing has ended with the click itself: nothing is written and nothing asked after it
    if (end === "done") expect(seen(v)).toEqual(want);
    const after = [v.writes.length, v.asks.length];
    if (first) await p.older();
    await finish(p, choice, end);
    if (!first) await p.older();
    expect(seen(v)).toEqual(want);
    const slot = v.el("place-slot");
    expect([slot.getAttribute("data-pending"), slot.getAttribute("aria-busy"), v.el("place-pill").getAttribute("aria-busy")]).toEqual([null, null, null]);
    // cards that did not come yet are still waited for, and nothing else
    expect(slot.classList.contains("is-updating")).toBe(choice === "pick" && end === "late");
    // no time that runs out later changes anything
    await wait(v);
    expect(seen(v)).toEqual(want);
    if (end === "done") expect([v.writes.length, v.asks.length]).toEqual(after);
  });
});

describe("a position found before, and the permission taken back", () => {
  it("is deleted at once, whatever the visitor did before the answer", async () => {
    for (const press of [null, ...Object.values(PRESS)]) {
      const permission = held<Permission>();
      const { v } = await open(AREA, [D], permission.given);
      if (press !== null) await v.fire(press);
      await permission.give("denied");
      const chosen = press === "other" || press === "place-scope-de";
      expect((v.kept() as { readonly how: string } | null)?.how, String(press)).toBe(chosen ? (press === "other" ? "manual" : "germany") : undefined);
      expect(v.el("place-kept").hidden, String(press)).toBe(!chosen);
    }
  });

  it("a click refused after it shows the server's cards; refused before it, the area's cards on their way are dropped", async () => {
    for (const denied of ["before", "after"]) {
      const permission = held<Permission>();
      const { v, land } = await open(AREA, [], permission.given);
      await v.fire("place-geo");
      if (denied === "before") await permission.give("denied");
      await refuse(v, 0);
      expect(v.asks).toHaveLength(denied === "before" ? 0 : 1);
      if (denied === "after") await permission.give("denied");
      await land(AREA.at, true);
      expect(seen(v), denied).toEqual({ ...SERVER, kept: null, told: "ip" });
      expect([v.el("place-slot").getAttribute("data-pending"), v.el("place-slot").classList.contains("is-updating")]).toEqual([null, false]);
    }
  });

  it("is not written again with a new month", async () => {
    const { v } = await open({ ...AREA, m: MONTH - 1 }, [], "denied");
    expect([v.kept(), v.writes]).toEqual([null, ["del viafrei.place"]]);
  });

  it("does not end a second click still to be answered", async () => {
    const permission = held<Permission>();
    const { v } = await open(AREA, [], permission.given);
    await v.fire("place-geo");
    await refuse(v, 0);
    await v.fire("place-geo");
    await permission.give("denied");
    expect(v.el("place-pill").getAttribute("aria-busy")).toBe("true");
  });

  it("leaves the area's cards that had come before it, without the line that says it is kept", async () => {
    const permission = held<Permission>();
    const { v } = await open(AREA, [AREA.at], permission.given);
    await v.fire("place-geo");
    await refuse(v, 0);
    expect(v.el("place-kept").hidden).toBe(false);
    await v.fire("place-geo");
    await permission.give("denied");
    expect(v.el("place-pill").getAttribute("aria-busy")).toBe("true");
    await refuse(v, 1);
    expect([seen(v).cards, v.kept(), v.el("place-kept").hidden]).toEqual(["Köln-Ehrenfeld", null, true]);
  });
});

describe("what a choice that shows nothing goes back to", () => {
  it("the kept place, while the server's guess is shown; later what is there", async () => {
    const { v, land } = await open(BONN, []);
    await land(BONN.at, false);
    expect(seen(v)).toEqual({ ...SERVER, kept: BONN.at, told: "ip" });
    await v.fire("place-geo");
    await refuse(v, 0);
    await land(BONN.at, true);
    expect(seen(v).cards).toBe("Bonn");
    await v.fire("other");
    await land(D, false);
    expect(v.places()).toEqual([BONN.at, BONN.at, D]);
  });

  it("in the header, with Germany kept: the name that is there, nothing asked and nothing told", async () => {
    const v = await visit({ kept: { at: null, label: "", how: "germany", m: MONTH }, config: { header: true }, path: "/de/news", position: 1 });
    await v.fire("place-geo");
    await wait(v);
    expect([v.pill()[1], v.el("place-kept").hidden, v.asks, v.told("vf:location")]).toEqual([WORDS.choose, false, [], []]);
    expect(v.told("vf:place").at(-1)).toMatchObject({ label: null, how: "none" });
  });

  it("what is there, when another window has chosen all of Germany meanwhile", async () => {
    const { v } = await open(null, []);
    v.store.set("viafrei.place", JSON.stringify({ at: null, label: "", how: "germany", m: MONTH }));
    await v.fire("place-geo");
    await refuse(v, 0);
    expect([v.asks, seen(v)]).toEqual([[], { ...SERVER, kept: "germany", told: "ip" }]);
  });

  it("all of Germany, shown for a position far outside it, stays when the next one does not come", async () => {
    const far: Reply = { body: '<section class="place" id="place-cards"><p>Deutschland</p></section>', headers: { "place-outside": "far" } };
    const v = await visit({ server: GUESS, kept: BONN, reply: (ask) => (ask.body["at"] === CELL ? far : { status: 404 }) });
    await v.fire("place-geo");
    await find(v, 0);
    await v.fire("place-geo");
    await refuse(v, 1);
    expect([v.places(), v.text("place-slot")]).toEqual([[BONN.at, CELL], "Deutschland"]);
  });

  it("the hold's end while the position is read: the server's name again, no longer busy", async () => {
    const { v } = await open(BONN, []);
    await v.fire("place-geo");
    await v.pass(v.config.holdMs);
    expect([v.pill().slice(0, 2), v.el("place-pill").getAttribute("aria-busy")]).toEqual([SERVER.pill, null]);
  });

  it("the kept place itself, picked and failed, is not asked for a second time", async () => {
    const { v, land } = await open(BONN, []);
    await v.fire("pick");
    await land(BONN.at, false);
    expect([v.places(), seen(v)]).toEqual([[BONN.at, BONN.at], { ...SERVER, kept: BONN.at, told: "ip" }]);
  });

  it("all of Germany, chosen while the kept place's cards are held: its radio leads back to the kept place, as the pill said", async () => {
    const { v } = await open(BONN, []);
    await v.fire("place-scope-de");
    expect(v.kept()).toEqual({ at: null, label: "", how: "germany", back: { at: BONN.at, label: "Bonn", how: "manual" }, m: MONTH });
  });

  it("the way back from all of Germany is a choice too: told when its cards came or failed, not when it is overtaken", async () => {
    const back = { at: null, label: "", how: "germany", back: { at: BONN.at, label: "Bonn", how: "manual" }, m: MONTH };
    for (const { end, told } of [
      { end: "good", told: ["saved"] },
      { end: "failed", told: ["none"] },
      { end: "overtaken", told: [] },
    ]) {
      const answers = [held<Reply>(), held<Reply>()];
      const v = await visit({ server: GUESS, kept: back, permission: new Promise(() => undefined), reply: (_, n) => answers[n]!.given });
      await v.fire("place-pill");
      if (end === "overtaken") await v.fire("other");
      await answers[0]!.give(end === "failed" ? { status: 404 } : cards(BONN.at));
      expect(v.told("vf:location").map((t) => t["source"]), end).toEqual(told);
    }
  });

  it("a newer choice leaves out the note of a position that did not come", async () => {
    const { v, land } = await open(BONN, []);
    await v.fire("place-geo");
    await refuse(v, 0);
    await v.fire("other");
    await land(BONN.at, true);
    expect(v.text("place-geo-msg")).toBe("");
    await land(D, true);
    expect([v.text("place-geo-msg"), seen(v).cards]).toEqual(["", "Düsseldorf"]);
  });
});

describe("the object a click found", () => {
  it("is not the name of a later, coarser position in the same area", async () => {
    const station = { status: 200, headers: { "spot-href": "/de/station/kassel-hbf", "spot-label": "Kassel%20Hbf" } };
    for (const { clicks, mine } of [
      { clicks: [20], mine: { label: "Kassel Hbf", k: "station", p: "kassel-hbf" } },
      { clicks: [20, 900], mine: { label: "Kassel", k: "point" } },
    ]) {
      const v = await visit({ path: "/de/station/kassel-hbf", reply: (ask) => (ask.url === "/fragment/spot" ? station : cards(CELL)) });
      for (const accuracy of clicks) {
        await v.fire("place-geo");
        v.positions.at(-1)!.ok({ ...HERE, accuracy });
        await v.settle();
      }
      await v.fire("place-mine");
      expect(v.recent()).toEqual([{ at: CELL, m: MONTH, ...mine }]);
    }
  });
});

describe("a motorway page's radius, set just before a choice", () => {
  /** One's own position at 25 km, and the cards of 5 km on their way. */
  const turned = async () => {
    const answers: ((r: Reply) => Promise<void>)[] = [];
    const v = await visit({
      server: GUESS,
      path: "/de/autobahn/a7",
      position: HERE,
      config: { around: { road: "A7", r: 25 } },
      reply: (_, n) => {
        if (n === 0) return cards(CELL);
        const answer = held<Reply>();
        answers.push(answer.give);
        return answer.given;
      },
    });
    await v.fire("place-geo");
    await v.fire(null, "vf:radius", { detail: { r: 5 } });
    return { v, answers, radii: () => v.asks.map((a) => a.body["r"]) };
  };

  it("is asked for again when the position stays, and the older answer is not shown", async () => {
    const { v, answers, radii } = await turned();
    const loads = v.told("vf:loaded").length;
    await v.fire("place-forget");
    // the page ends its own "updating" on this word, before the next ask
    expect([radii(), v.told("vf:loaded").length]).toEqual([[25, 5, 5], loads + 1]);
    await answers[0]!(cards(AWAY));
    expect([v.text("place-slot"), v.el("place-slot").classList.contains("is-updating")]).toEqual(["Kassel", true]);
    await answers[1]!(cards(CELL));
    await v.fire("place-forget");
    // there now: not asked for once more
    expect(radii()).toHaveLength(3);
  });

  it("is asked for again after a place whose cards failed, not after all of Germany or a place that came", async () => {
    const ends = [
      { press: "other", good: false, asked: [25, 5, 25, 5] },
      { press: "other", good: true, asked: [25, 5, 25] },
      { press: "place-scope-de", good: true, asked: [25, 5] },
    ];
    for (const { press, good, asked } of ends) {
      const { v, answers, radii } = await turned();
      await v.fire(press);
      await answers[1]?.(good ? cards(D) : { status: 404 });
      expect(radii(), `${press} ${String(good)}`).toEqual(asked);
      expect(v.told("vf:loaded").at(-1)).toEqual({ ok: good });
    }
  });
});
