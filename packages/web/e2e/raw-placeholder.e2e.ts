/**
 * No page serves a raw placeholder ("{Jahr}", "{n}"): every page type in every language, read as a person's browser reads
 * it, with the cards its script asks for later. Text, the attributes a person or a search engine reads and the structured
 * data are judged. A word pattern the page's own script fills stays in a `data-` attribute, a `<template>` or the one
 * `<meta name="vf-offline">`, which are not shown; the search address in the structured data carries `{search_term_string}`,
 * the word schema.org's SearchAction prescribes.
 */
import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIVE_LANGS } from "../src/site/pages.js";
import { startApiStandIn } from "./api-stand-in.js";
import { cardsFragment, PERSON_UA } from "./cards-later.js";
import { PAGE_TYPES } from "./page-list.js";
import { startShell } from "./server.js";

const PORT = 9043;
const BASE = `http://127.0.0.1:${String(PORT)}`;
let api: Awaited<ReturnType<typeof startApiStandIn>>;
let shell: ChildProcess;
beforeAll(async () => {
  api = await startApiStandIn();
  shell = await startShell(PORT, { VIAFREI_API_URL: api.url });
});
afterAll(async () => {
  shell?.kill();
  await api?.close();
});

const TOKEN = /\{[\p{L}_][\p{L}\p{N}_.]*\}/gu;

/** The raw placeholders of a page, each with the text around it. */
function rawPlaceholders(html: string): string[] {
  const shown = html
    .replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/giu, "")
    .replace(/<(style|template)\b[^>]*>[\s\S]*?<\/\1>/giu, "")
    .replace(/<meta name="vf-offline"[^>]*>/giu, "")
    .replace(/\/search\?q=\{search_term_string\}/gu, "")
    .replace(/\sdata-[\w-]+="[^"]*"/gu, "");
  return [...shown.matchAll(TOKEN)].map((m) => shown.slice(Math.max(0, m.index - 60), m.index + m[0].length + 20).replace(/\s+/gu, " "));
}

describe("no raw placeholder in a served page", () => {
  it("the check finds one in a text, an attribute and the structured data, and leaves a script's own patterns", () => {
    expect(rawPlaceholders("<p>© Amt {Jahr}</p>")).toHaveLength(1);
    expect(rawPlaceholders('<a title="{n} mehr">x</a>')).toHaveLength(1);
    expect(rawPlaceholders('<script type="application/ld+json">{"name":"{x}"}</script>')).toHaveLength(1);
    expect(rawPlaceholders('<script>f("{t}")</script><p data-failed="Stand {t}">ok</p><template><b>{n}</b></template>')).toEqual([]);
  });
  for (const lang of LIVE_LANGS)
    it(`${lang}: every page type`, { timeout: 60_000 }, async () => {
      const found: string[] = [];
      for (const type of PAGE_TYPES) {
        const path = await type.path(BASE, lang);
        const res = await fetch(BASE + path, { headers: { "user-agent": PERSON_UA, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } });
        expect(res.status, path).toBe(200);
        const html = await res.text();
        found.push(...rawPlaceholders(html + ((await cardsFragment(BASE, html)) ?? "")).map((x) => `${type.id}: ${x}`));
      }
      expect(found).toEqual([]);
    });
});
