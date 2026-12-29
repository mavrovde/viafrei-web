/**
 * No word of the privacy notice, of the imprint or of the terms of use changes unseen (#335): a checksum per section of what the real
 * pages print, in every live language and under every setting that changes a text. A sentence that goes, comes or
 * changes turns the pin of its section red, and the message names the page, the setting and the section.
 *
 * What is pinned is what a reader gets: the words of a section, where its links lead, the ids others link to, and the
 * order of the sections.
 *
 * A legal text is changed on purpose, with the data steward's ruling. Then write the pins anew and commit them with the
 * change, so the reviewer sees which sections moved:
 *
 *   VF_LEGAL_WRITE=1 npx vitest run packages/web/test/legal-pins.test.ts
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type ViteDevServer } from "vite";
import { getViteConfig } from "astro/config";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { LIVE_LANGS, pathFor, type Lang } from "../src/site/pages.js";
import { startApiMockServer } from "./api-mock-server.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PINS = fileURLToPath(new URL("./fixtures/legal-pins.json", import.meta.url));
const WRITE = process.env["VF_LEGAL_WRITE"] === "1";

/** Section by section: its name (the id or the words of its heading) and the checksum of what it prints. */
type Sections = Readonly<Record<string, string>>;
/** `datenschutz` the binding German notice by setting; the others by language: `privacy` its translations, a section's pin over all settings. */
type Pins = { readonly datenschutz: Readonly<Record<string, Sections>>; readonly privacy: Readonly<Record<string, Sections>>; readonly impressum: Readonly<Record<string, Sections>>; readonly terms: Readonly<Record<string, Sections>> };

const IDENTITY = { IMPRESSUM_NAME: "Erika Mustermann", IMPRESSUM_STREET: "Musterweg 1", IMPRESSUM_CITY: "12345 Musterstadt", IMPRESSUM_EMAIL: "kontakt@example.org" };
type Setting = { readonly env: Readonly<Record<string, string>>; readonly googleTag?: string; readonly clarityId?: string };
/** Every setting a word of the notice depends on, each once on and once off. */
const SETTINGS: Readonly<Record<string, Setting>> = {
  "no tag": { env: {} },
  "a tag": { env: {}, googleTag: "G-X" },
  "a tag and Clarity": { env: {}, googleTag: "G-X", clarityId: "c" },
  "Clarity without a tag": { env: {}, clarityId: "c" },
  "a place on the motorway pages": { env: { VF_MOTORWAY_AROUND: "1" } },
  "the address pending": { env: { IMPRESSUM_STREET: "[Straße]" } },
  "a phone and an authority": { env: { IMPRESSUM_PHONE: "+49 30 000000", IMPRESSUM_AUTHORITY: "die Behörde" } },
};
const OPTIONAL = ["VF_MOTORWAY_AROUND", "IMPRESSUM_PHONE", "IMPRESSUM_AUTHORITY"];
const saved = Object.fromEntries([...Object.keys(IDENTITY), ...OPTIONAL, "VIAFREI_API_URL"].map((k) => [k, process.env[k]]));

let api: Awaited<ReturnType<typeof startApiMockServer>> | undefined;
let vite: ViteDevServer | undefined;
let container: AstroContainer;

beforeAll(async () => {
  api = await startApiMockServer();
  process.env["VIAFREI_API_URL"] = api.url;
  const config = await (getViteConfig({}, { root: ROOT, logLevel: "error" }) as (e: { mode: string; command: "serve" | "build" }) => Promise<Record<string, unknown>>)({ mode: "test", command: "serve" });
  vite = await createServer({ ...config, configFile: false, root: ROOT, logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom" });
  container = await AstroContainer.create();
  const svelte = (await vite.ssrLoadModule("@astrojs/svelte/server.js")) as { default: Parameters<AstroContainer["addServerRenderer"]>[0] extends { renderer: infer R } ? R : never };
  container.addServerRenderer({ name: "@astrojs/svelte", renderer: svelte.default });
  container.addClientRenderer({ name: "@astrojs/svelte", entrypoint: "@astrojs/svelte/client.js" });
}, 60_000);

afterAll(async () => {
  await vite?.close();
  await api?.close();
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

/** The legal text of the page, as a visitor gets it. */
async function article(page: "datenschutz" | "impressum" | "terms", lang: Lang, s: Setting): Promise<string> {
  if (vite === undefined) throw new Error("vite did not start");
  for (const k of OPTIONAL) delete process.env[k];
  Object.assign(process.env, IDENTITY, s.env);
  const path = pathFor(page, lang);
  const prefixed = path.startsWith(`/${lang}/`);
  const mod = (await vite.ssrLoadModule(prefixed ? `/src/pages/[lang]/${page}.astro` : `/src/pages/${page}.astro`)) as { default: Parameters<AstroContainer["renderToString"]>[0] };
  const html = await container.renderToString(mod.default, {
    params: prefixed ? { lang } : {},
    request: new Request(`https://viafrei.de${path}`, { headers: { "accept-language": lang, "user-agent": "Mozilla/5.0" } }),
    locals: { nonce: "n", googleTag: s.googleTag, clarityId: s.clarityId, mapPlatform: "other" },
  });
  const text = /<article class="legal[^>]*>([\s\S]*?)<\/article>/u.exec(html)?.[1];
  if (text === undefined) throw new Error(`${path} prints no legal text`);
  return text;
}

const BLOCK = /<\/?(?:h[1-6]|p|ul|ol|li|br|section|div)\b[^>]*>/gu;
/** What a reader gets of `html`: its words, a line per block, with the ids and the addresses of its links beside them. */
const readable = (html: string): string =>
  html
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gu, "")
    .replace(/<([a-z][\w-]*)\b([^>]*)>/gu, (tag, name: string, attrs: string) => {
      const mark = [/\sid="([^"]*)"/u.exec(attrs)?.[1], name === "a" ? /\shref="([^"]*)"/u.exec(attrs)?.[1] : undefined].filter((x) => x !== undefined);
      return `${tag}${mark.map((x) => `[${x}]`).join("")}`;
    })
    .replace(BLOCK, "\n")
    .replace(/<[^>]*>/gu, "")
    .replace(/&#(\d+);/gu, (_, n: string) => String.fromCodePoint(Number(n)))
    .split("\n")
    .map((x) => x.replace(/\s+/gu, " ").trim())
    .filter((x) => x !== "")
    .join("\n");

/** The sections of a legal text, cut before every heading: by the heading's id, else its words; what stands before the first is "top". */
function sectionsOf(html: string): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const part of html.split(/(?=<h[23]\b)/u)) {
    const heading = /^<h[23]\b([^>]*)>([\s\S]*?)<\/h[23]>/u.exec(part);
    const name = heading === null ? "top" : (/\sid="([^"]*)"/u.exec(heading[1] ?? "")?.[1] ?? readable(heading[2] ?? ""));
    if (Object.hasOwn(out, name)) throw new Error(`two sections are named "${name}"`);
    out[name] = readable(part);
  }
  return out;
}
const pin = (text: string): string => createHash("sha256").update(text).digest("hex").slice(0, 16);
const pinned = (sections: Readonly<Record<string, string>>): Sections => Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, pin(v)]));

const TRANSLATED: readonly Lang[] = LIVE_LANGS.filter((l) => l !== "de");
/** A translation of the notice: each section with what it says under every setting, one after the other. */
async function translated(lang: Lang): Promise<Sections> {
  const said: Record<string, string> = {};
  for (const [name, s] of Object.entries(SETTINGS)) for (const [k, v] of Object.entries(sectionsOf(await article("datenschutz", lang, s)))) said[k] = `${said[k] ?? ""}\n[${name}]\n${v}`;
  return pinned(said);
}
const held = (): Pins => JSON.parse(readFileSync(PINS, "utf8")) as Pins;
const RENEW = "a legal text changed: with the data steward's ruling, renew the pins as this file's head says";
/** The sections that differ from their pins, by name; `gone` and `new` ones too, and the same sections in another order. */
const moved = (is: Sections, was: Sections | undefined): string[] => {
  const [now, before] = [Object.keys(is), Object.keys(was ?? {})];
  const differ = [...new Set([...now, ...before])].flatMap((k) => (is[k] === was?.[k] ? [] : [`${k}: ${was?.[k] === undefined ? "new" : is[k] === undefined ? "gone" : "changed"}`]));
  const at = now.findIndex((k, i) => k !== before[i]);
  return differ.length > 0 || at === -1 ? differ : [`${now[at] ?? ""}: stands where "${before[at] ?? ""}" stood`];
};

describe("the legal texts stand as they were ruled", () => {
  if (WRITE) {
    it("writes the pins", async () => {
      if (process.env["CI"] !== undefined) throw new Error("the pins are renewed by a person, never in CI");
      const notice: Record<string, Sections> = {};
      const privacy: Record<string, Sections> = {};
      const impressum: Record<string, Sections> = {};
      const terms: Record<string, Sections> = {};
      for (const [name, s] of Object.entries(SETTINGS)) notice[name] = pinned(sectionsOf(await article("datenschutz", "de", s)));
      for (const lang of TRANSLATED) privacy[lang] = await translated(lang);
      for (const lang of LIVE_LANGS) {
        terms[lang] = pinned(sectionsOf(await article("terms", lang, SETTINGS["no tag"]!)));
        impressum[lang] = pinned(sectionsOf(await article("impressum", lang, SETTINGS["a phone and an authority"]!)));
      }
      writeFileSync(PINS, `${JSON.stringify({ datenschutz: notice, privacy, impressum, terms } satisfies Pins, null, 2)}\n`);
    }, 120_000);
    return;
  }

  it.each(Object.keys(SETTINGS))("the binding privacy notice: %s", async (name) => {
    expect(moved(pinned(sectionsOf(await article("datenschutz", "de", SETTINGS[name]!))), held().datenschutz[name]), `datenschutz, ${name}: ${RENEW}`).toEqual([]);
  }, 60_000);

  it.each(TRANSLATED)("the privacy notice under every setting: %s", async (lang) => {
    expect(moved(await translated(lang), held().privacy[lang]), `/${lang} datenschutz: ${RENEW}`).toEqual([]);
  }, 60_000);

  it.each(LIVE_LANGS)("the terms of use: %s", async (lang) => {
    expect(moved(pinned(sectionsOf(await article("terms", lang, SETTINGS["no tag"]!))), held().terms[lang]), `terms ${lang}: ${RENEW}`).toEqual([]);
  }, 60_000);

  it.each(LIVE_LANGS)("the imprint: %s", async (lang) => {
    expect(moved(pinned(sectionsOf(await article("impressum", lang, SETTINGS["a phone and an authority"]!))), held().impressum[lang]), `impressum ${lang}: ${RENEW}`).toEqual([]);
  }, 60_000);

  it("pins no language, setting or section that is not there, and each setting changes the notice", () => {
    const pins = held();
    expect([Object.keys(pins.datenschutz), Object.keys(pins.privacy)]).toEqual([Object.keys(SETTINGS), [...TRANSLATED]]);
    expect([Object.keys(pins.impressum), Object.keys(pins.terms)]).toEqual([[...LIVE_LANGS], [...LIVE_LANGS]]);
    const distinct = new Set(Object.values(pins.datenschutz).map((s) => JSON.stringify(s)));
    // "Clarity without a tag" says what "no tag" says: Clarity runs only beside the tag
    expect(pins.datenschutz["Clarity without a tag"]).toEqual(pins.datenschutz["no tag"]);
    expect(distinct.size).toBe(Object.keys(SETTINGS).length - 1);
  });

  it("names a section that changed, came or went, and two that changed places", () => {
    const was = { a: "1", b: "2", c: "3" };
    expect(moved({ a: "1", b: "2", c: "3" }, was)).toEqual([]);
    expect(moved({ a: "1", b: "9", d: "4" }, was)).toEqual(["b: changed", "d: new", "c: gone"]);
    expect(moved({ a: "1", c: "3", b: "2" }, was)).toEqual(['c: stands where "b" stood']);
  });

  it("the reader sees a word, a link's address and an id, and no markup", () => {
    const html = '<h2 id="a">Eins</h2><p>Ein <strong>Satz</strong>.<br>Noch <a href="/x" rel="y">einer</a></p><h3>Zwei</h3><p>Ende</p>';
    expect(sectionsOf(html)).toEqual({ a: "[a]Eins\nEin Satz.\nNoch [/x]einer", Zwei: "Zwei\nEnde" });
  });
});
