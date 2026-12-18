/**
 * A block written after the page's first byte (`lib/streamed-block.ts`): a read that throws is the block's degraded
 * markup and an error line, never a cut page; a read that answers is the block. The news page's traffic section reads
 * through it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { setLogSink } from "../src/lib/log.js";
import { streamedBlock } from "../src/lib/streamed-block.js";

describe("lib/streamed-block: a late block's failure is its degraded markup and a logged error", () => {
  it("a read that throws: not ok, one error line with the block's key and the error", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      const r = await streamedBlock("news_traffic", () => Promise.reject(new Error("api read threw")));
      expect(r).toEqual({ ok: false });
      expect(lines).toHaveLength(1);
      const line = JSON.parse(lines[0]!) as { level: number; kind: string; key: string; err: unknown };
      expect([line.level, line.kind, line.key]).toEqual([50, "block_failed", "news_traffic"]);
      expect(JSON.stringify(line.err)).toContain("api read threw");
    } finally {
      restore();
    }
  });

  it("a read that answers: its value, nothing logged", async () => {
    const lines: string[] = [];
    const restore = setLogSink((l) => lines.push(l));
    try {
      expect(await streamedBlock("news_traffic", () => Promise.resolve("<p>x</p>"))).toEqual({ ok: true, value: "<p>x</p>" });
      expect(lines).toEqual([]);
    } finally {
      restore();
    }
  });

  it("the news page's traffic section reads through it, its failure the section's error line", () => {
    const src = readFileSync(new URL("../src/components/NewsTraffic.astro", import.meta.url), "utf8");
    expect(src).toMatch(/await streamedBlock\("news_traffic", \(\) => newsTrafficFromApi\(/);
    expect(src).toContain("const traffic = read.ok ? read.value : null;");
    expect(src).toMatch(/traffic === null \? <p class="news-traffic news-traffic--error">/);
  });
});
