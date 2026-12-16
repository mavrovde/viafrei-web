/**
 * The location island as a file (`location/island.ts`, `islandLoader`, `/fragment/island.js`): the page prints only its
 * configuration and a loader; after the first paint the loader adds the file once and runs the island with that
 * configuration. The island's own behaviour is `location.test.ts`'s, which runs `islandScript` (the same functions).
 */
import { describe, expect, it } from "vitest";
import { INLINE_SCRIPTS } from "../src/lib/inline-scripts.js";
import { RETRY_WAITS_MS } from "../src/lib/fragment-retry.js";
import { ISLAND_SCRIPT_CACHE, ISLAND_SCRIPT_ROUTE, islandFileText, islandLoader, islandScriptFile, islandScriptVersion } from "../src/location/island.js";

const CFG = { lang: "de" as const, server: { source: "ip" as const, at: "ags:05315000", label: "Köln </script>" }, labels: {} as never, cell: { lat: 0, lon: 0 } };

type Fake = { added: { src: string; nonce: string; onload?: () => void; onerror?: () => void }[]; runs: unknown[][]; frame: () => void; task: () => void; w: Record<string, unknown> };

function load(script: string, w: Record<string, unknown> = {}): Fake {
  const added: Fake["added"] = [];
  const runs: unknown[][] = [];
  let frameCb: (() => void) | undefined;
  let taskCb: (() => void) | undefined;
  w["vfIsland"] ??= undefined;
  const document = {
    currentScript: { nonce: "N0nce" },
    createElement: () => ({ src: "", nonce: "" }) as Fake["added"][number],
    head: { appendChild: (s: Fake["added"][number]) => added.push(s) },
  };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- the loader's own text, run as the browser runs it
  new Function("window", "document", "requestAnimationFrame", "setTimeout", script)(
    w,
    document,
    (cb: () => void) => void (frameCb = cb),
    (cb: () => void) => void (taskCb = cb),
  );
  return { added, runs, frame: () => frameCb?.(), task: () => taskCb?.(), w };
}

describe("location/island: the island as a file, loaded after the first paint", () => {
  it("the file defines the island and its retry, the build's minified functions; its version is its body's hash", () => {
    expect(islandFileText()).toBe(`window.vfIsland=${INLINE_SCRIPTS.island};window.vfRetry=${INLINE_SCRIPTS.retry};`);
    expect(islandScriptVersion()).toMatch(/^[\w-]{12}$/);
  });

  it("answers its own version, immutable, and refuses any other version or parameter", async () => {
    const v = islandScriptVersion();
    const r = islandScriptFile(new Request(`http://shell${ISLAND_SCRIPT_ROUTE}?v=${v}`));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(r.headers.get("cache-control")).toBe(ISLAND_SCRIPT_CACHE);
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
    expect(await r.text()).toBe(islandFileText());
    for (const q of ["v=old", "", `v=${v}&x=1`]) expect(islandScriptFile(new Request(`http://shell${ISLAND_SCRIPT_ROUTE}?${q}`)).status, q).toBe(400);
    expect(islandScriptFile(new Request(`http://shell${ISLAND_SCRIPT_ROUTE}?v=${v}`, { method: "POST" })).status).toBe(405);
  });

  it("the page's loader carries no island code; after a frame and a task it adds the file once, under the nonce, and runs the island with its configuration", async () => {
    const script = islandLoader(CFG);
    expect(script).not.toContain(INLINE_SCRIPTS.island);
    // no label closes the script element it is printed into
    expect(script).not.toContain("</script>");
    const runs: unknown[][] = [];
    const f = load(script);
    expect(f.added).toEqual([]);
    f.frame();
    expect(f.added).toEqual([]);
    f.task();
    expect(f.added).toHaveLength(1);
    expect(f.added[0]).toMatchObject({ src: `${ISLAND_SCRIPT_ROUTE}?v=${islandScriptVersion()}`, nonce: "N0nce" });
    // a second island on the same page shares the one file
    const g = load(islandLoader({ ...CFG, lang: "en" }), f.w);
    g.frame();
    g.task();
    expect(f.added).toHaveLength(1);
    expect(g.added).toEqual([]);
    f.w["vfRetry"] = "retry";
    f.w["vfIsland"] = (...a: unknown[]) => void runs.push(a);
    f.added[0]!.onload?.();
    await new Promise((ok) => setTimeout(ok, 0));
    expect(runs).toHaveLength(2);
    const [w, cfg, retry, waits] = runs[0]!;
    expect(w).toBe(f.w);
    expect(cfg).toMatchObject({ lang: "de", server: { label: "Köln </script>" } });
    expect(retry).toBe("retry");
    expect(waits).toEqual(RETRY_WAITS_MS);
    expect(runs[1]![1]).toMatchObject({ lang: "en" });
  });

  it("a file that fails runs no island and says which file failed", async () => {
    const f = load(islandLoader(CFG));
    f.frame();
    f.task();
    // the browser reports it as an uncaught rejection in the console: never swallowed
    const seen: unknown[] = [];
    const hear = (e: unknown): void => void seen.push(e);
    process.on("unhandledRejection", hear);
    try {
      f.added[0]!.onerror?.();
      await expect(f.w["vfIslandP"] as Promise<unknown>).rejects.toThrow(/island file failed: \/fragment\/island\.js\?v=/);
      await new Promise((ok) => setTimeout(ok, 10));
    } finally {
      process.off("unhandledRejection", hear);
    }
    expect(String(seen[0])).toMatch(/island file failed/);
  });
});
