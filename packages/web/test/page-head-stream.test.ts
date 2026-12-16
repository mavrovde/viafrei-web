/**
 * `PageHead` streams: its H1 leaves before its slot answers. A page's late first block (`LateFirst`, the cards' reads)
 * stands in that slot; were the element written as a tag held in a variable, Astro would render it as a component and
 * its slot whole to a string first, and the H1 would wait for the cards (measured on the built shell: the H1 of a Land
 * page left with the cards, ~640 ms after the first byte).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { wellFormed } from "@viafrei/design/testing";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
let vite: ViteDevServer | undefined;
let container: AstroContainer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the component module's default export, loaded through Vite
let PageHead: any;

beforeAll(async () => {
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  PageHead = ((await vite.ssrLoadModule("/src/components/PageHead.astro")) as { default: unknown }).default;
  container = await AstroContainer.create({ streaming: true });
}, 60_000);

afterAll(async () => {
  await vite?.close();
});

const within = <T,>(p: Promise<T>, ms: number): Promise<T | "late"> => Promise.race([p, new Promise<"late">((ok) => setTimeout(() => ok("late"), ms))]);

describe("PageHead's H1 leaves before its slot answers", () => {
  for (const as of ["section", "div"] as const) {
    it(`as a ${as}: the open tag and the H1 while the slot waits; the slot and the close tag once it answers`, async () => {
      let answer: (html: string) => void = () => undefined;
      const late = new Promise<string>((ok) => (answer = ok));
      const res = (await container.renderToResponse(PageHead, { props: { h1: "Bayern & Co", as, class: 'x"y' }, slots: { default: late } })) as Response;
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let shell = "";
      while (!shell.includes("</h1>")) {
        const c = await within(reader.read(), 5_000);
        expect(c, "the H1 waited for the slot").not.toBe("late");
        const chunk = c as ReadableStreamReadResult<Uint8Array>;
        if (chunk.done) break;
        shell += dec.decode(chunk.value, { stream: true });
      }
      expect(shell).toMatch(new RegExp(`<${as} class="wrap pagehead x&quot;y">\\s*<h1>Bayern &amp; Co</h1>`, "u"));
      expect(shell).not.toContain("late block");
      // a string slot is text (escaped): the block's place is what counts here
      answer("late block");
      let rest = "";
      for (let c = await reader.read(); !c.done; c = await reader.read()) rest += dec.decode(c.value, { stream: true });
      const html = shell + rest;
      expect(html).toMatch(new RegExp(`</h1>\\s*late block\\s*</${as}>$`, "u"));
      expect(wellFormed(html)).toEqual([]);
    }, 30_000);
  }
});
