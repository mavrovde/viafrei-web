/**
 * The language menu (viafrei-web#48, #358): its links are the clean addresses the page's hreflang names, on every page
 * with a header, in the header and in the footer; its script tells the server the choice, for a click in the menu alone.
 */
import { fileURLToPath } from "node:url";
import { all } from "@viafrei/design/testing";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { langChoiceScript } from "../src/i18n/lang-choice.js";
import { LIVE_LANGS, pathFor } from "../src/site/pages.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
type Component = Parameters<AstroContainer["renderToString"]>[0];
let vite: ViteDevServer | undefined;
let container: AstroContainer;

beforeAll(async () => {
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
}, 60_000);
afterAll(async () => {
  await vite?.close();
});

const render = async (file: string, props: Readonly<Record<string, unknown>>): Promise<string> => {
  const component = ((await vite!.ssrLoadModule(file)) as { default: Component }).default;
  return container.renderToString(component, { props, locals: { nonce: "n", googleTag: undefined, clarityId: undefined } as unknown as App.Locals });
};
const links = (html: string) => all(html, ".langs a").map((a) => ({ lang: a.attrs["hreflang"], href: a.attrs["href"], rel: a.attrs["rel"] }));

describe("the menu's links", () => {
  it.each([["the header", "/src/components/Header.astro"], ["the footer", "/src/components/Footer.astro"]])("%s: one ordinary link a language, to its clean address", async (_, file) => {
    const html = await render(file, { lang: "bg", page: "connect" });
    expect(links(html).sort((a, b) => String(a.lang).localeCompare(String(b.lang)))).toEqual([...LIVE_LANGS].sort((a, b) => a.localeCompare(b)).map((lang) => ({ lang, href: pathFor("connect", lang), rel: undefined })));
  });
  it("a page that is no row of the map: the addresses it names", async () => {
    const hrefs = Object.fromEntries(LIVE_LANGS.map((l) => [l, `/${l}/place/koeln`]));
    const html = await render("/src/components/LanguageList.astro", { lang: "de", page: "start", variant: "list", hrefs });
    expect(links(html).map((x) => x.href).sort()).toEqual(Object.values(hrefs).sort());
  });
});

describe("the menu's script", () => {
  type Listener = (e: { readonly target: unknown }) => void;
  /** Runs the text the page carries, and gives what a click on `target` sends. */
  const clicked = async (target: unknown, beacon = true): Promise<readonly unknown[]> => {
    const on: Listener[] = [];
    const sendBeacon = vi.fn((_url: string, _body: Blob) => true);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- running the shipped text is the point
    new Function("document", "navigator", langChoiceScript())({ addEventListener: (_: string, f: Listener) => on.push(f) }, beacon ? { sendBeacon } : {});
    for (const f of on) f({ target });
    return Promise.all(sendBeacon.mock.calls.map(async ([url, body]) => [url, body.type, await body.text()]));
  };
  /** An element inside a link: `inMenu` says whether the menu's selector finds it. */
  const within = (inMenu: boolean) => ({ closest: (selector: string) => (inMenu && selector === ".langs a[hreflang]" ? { pathname: "/bg/connect" } : null) });

  it("is on every page with the header", async () => {
    const html = await render("/src/components/Header.astro", { lang: "de", page: "connect" });
    expect(html.includes(langChoiceScript())).toBe(true);
  });
  it("sends the address chosen, as JSON (a form's type would be refused as another site's), beside the navigation", async () => {
    expect(await clicked(within(true))).toEqual([["/bg/connect", "application/json", "{}"]]);
  });
  it("sends nothing for any other click, nor in a browser without sendBeacon", async () => {
    expect([await clicked(within(false)), await clicked({}), await clicked(null), await clicked(within(true), false)]).toEqual([[], [], [], []]);
  });
});
