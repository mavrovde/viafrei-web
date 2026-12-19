/**
 * web#123 § 5 and § 6 (the landing redesign): the "Ready in one minute" card, rendered, in every live language —
 *   - the draft notice is kept, word for word, as a quiet inline badge on the sign (not a second yellow field);
 *   - the endpoint and its copy button are one box, the button at its right end (the chip no longer wraps);
 *   - "show the steps for your client" is the one button (an outline one, of the full target height), the developer
 *     guide a plain text link under it;
 *   - the sign itself stays the Autobahn sign (#748, owner 2026-10-14/15): its `.band`, its blue and its white rim.
 * And § 6: secondary descriptions and status summaries are set at the 14 px step (`--fs-meta`), never below it.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { all, first, text } from "@viafrei/design/testing";
import { t } from "../src/i18n/index.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CSS = readFileSync(new URL("../src/styles/site.css", import.meta.url), "utf8");
const TOKENS = readFileSync(new URL("../../design/tokens.css", import.meta.url), "utf8");
let vite: ViteDevServer | undefined;
let container: AstroContainer;

beforeAll(async () => {
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
}, 30_000);

afterAll(async () => {
  await vite?.close();
});

const render = async (lang: (typeof LIVE_LANGS)[number]): Promise<string> => {
  const mod = (await vite!.ssrLoadModule("/src/components/Start.astro")) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  return container.renderToString(mod.default, { props: { lang } });
};

describe("the connect card (web#123 § 5), rendered in every live language", () => {
  it("keeps the sign, the draft words, the endpoint chip, one button for the client steps and the guide as a text link", async () => {
    for (const lang of LIVE_LANGS) {
      const html = await render(lang);
      expect(all(html, "section#start div.band"), lang).toHaveLength(1);
      const draft = first(html, "p.draft.draft--on-sign")!;
      expect(text(draft), lang).toBe(t(lang, "start.draft"));
      expect(all(html, "div.endpoint span.endpoint-chip"), lang).toHaveLength(1);
      expect(all(html, "div.endpoint span.endpoint-chip button"), lang).toHaveLength(1);
      const summary = first(html, "summary.fold__summary")!;
      expect(summary.attrs["class"], lang).toBe("fold__summary btn btn--on-sign btn--sm");
      expect(text(summary), lang).toBe(t(lang, "connect.showClients"));
      const guide = first(html, "p.start__dev a")!;
      expect(guide.attrs["href"], lang).toBe(pathFor("developers", lang));
      expect(guide.attrs["class"], lang).toBeUndefined();
      expect(text(guide), lang).toBe(t(lang, "connect.cta"));
      // the guide is no second button on the card: the client steps' summary is its one button
      expect(all(html, "section#start a.btn"), lang).toHaveLength(0);
    }
  }, 60_000);
});

describe("the card's and the summaries' styles (web#123 § 5, § 6)", () => {
  const flat = CSS.replace(/\s+/gu, " ");
  it("the draft is a quiet badge in the sign's own pair, the yellow its rim only; the sign keeps its blue and white rim", () => {
    expect(flat).toContain(".band .draft--on-sign { background: transparent; color: var(--on-sign); box-shadow: inset 0 0 0 1px var(--sign-hi);");
    expect(flat).toContain(".band { background: var(--sign-bg); color: var(--on-sign); border-radius: var(--r); padding: var(--s-6); box-shadow: inset 0 0 0 3px var(--on-sign), inset 0 0 0 6px var(--sign-bg); }");
  });
  it("the client steps' button is an outline one of the full target height; the copy button stays at the chip's right end", () => {
    expect(flat).toContain("#start .fold--on-sign > .fold__summary.btn--on-sign { min-height: var(--target); background: transparent; color: var(--on-sign); border-color: var(--on-sign); }");
    expect(flat).toContain("#start .endpoint .endpoint-chip { display: flex; flex-wrap: nowrap; }");
    expect(flat).toContain("#start .endpoint .endpoint-chip__url { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }");
  });
  it("§ 6: the 14 px step exists, and the motorway chips, the heat leads, the endpoint label and the connected note use it", () => {
    expect(TOKENS).toMatch(/--fs-meta: 0\.875rem;/u);
    expect(flat).toMatch(/\.mwc \{ [^}]*font-size: var\(--fs-meta\);/u);
    expect(flat).toContain(".desk__heat :is(.motorway-top__lead, .station-top__lead) { font-size: var(--fs-meta);");
    expect(flat).toMatch(/\.endpoint__label \{ [^}]*font-size: var\(--fs-meta\);/u);
    expect(flat).toContain(".desk--home .hero__connected { margin-block-end: var(--s-2); font-size: var(--fs-meta); }");
    expect(flat).toMatch(/\.placebar__kept \{ [^}]*font-size: var\(--fs-meta\);/u);
    // the place status summary under the H1 and in the home's place block (the credit lines stay at the 13 px credit floor)
    expect(flat).toMatch(/\.topitems \{ [^}]*font-size: var\(--fs-meta\);/u);
    expect(flat).toMatch(/\.pagefirst__lines, \.pagefirst__sources \{ font-size: var\(--fs-0\);/u);
    // the beta pill keeps 14 px on a phone too
    expect(flat).not.toMatch(/\.beta-pop__pill \{ font-size: 0\.75rem; \}/u);
    expect(flat).toContain(".beta-pop__pill { font-size: var(--fs-meta); }");
  });
});
