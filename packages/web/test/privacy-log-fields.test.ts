/**
 * The access log's derived fields (data-steward ruling of 2026-12-17, the edge's crawler verification): one bullet in
 * section 3 "Website viafrei.de", verbatim, right after the User-Agent bullet; the purpose, the legal basis and the
 * retention of that section unchanged; and the record (PRIVACY-overload.md) names the same four fields.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const REPO = new URL("../../../", import.meta.url);
const read = (rel: string): string => readFileSync(new URL(rel, REPO), "utf8");
const privacy = read("packages/web/src/components/LegalPrivacy.astro");
const record = read("packages/web/PRIVACY-overload.md").replace(/\s+/gu, " ");

const BULLET =
  "<li>vom Server abgeleitete Einordnungen der Anfrage: ob Cloudflare sie als geprüften Suchmaschinen- oder KI-Crawler gekennzeichnet hat, ob die IP-Adresse in den veröffentlichten Adressbereichen des Betreibers liegt, dessen Crawler die Browserkennung angibt, welcher Art die Browserkennung ist (Suchmaschine, Crawler, SEO-Werkzeug oder keine) und ob diese Adresslisten höchstens 14 Tage alt sind,</li>";

const section = privacy.slice(privacy.indexOf("<h3>Website viafrei.de</h3>"), privacy.indexOf("<h3>MCP-Endpunkt mcp.viafrei.de</h3>"));
const list = section.slice(section.indexOf("<ul>"), section.indexOf("</ul>"));
const items = [...list.matchAll(/<li>[\s\S]*?<\/li>/gu)].map((m) => m[0]);

describe("Datenschutz section 3: the access log's derived fields (steward 2026-12-17)", () => {
  it("is the steward's bullet, verbatim, once, right after the User-Agent bullet", () => {
    const at = items.indexOf(BULLET);
    expect(at).toBeGreaterThan(0);
    expect(items[at - 1]).toBe("<li>die Browserkennung (User-Agent),</li>");
    expect(privacy.split(BULLET)).toHaveLength(2);
  });

  it("leaves the section's purpose, legal basis and retention as they were", () => {
    // the section's words with the markup stripped: the legal basis is text, not a pinned tag (#922 B2)
    expect(section.replace(/<[^>]+>/gu, "")).toContain("Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO.");
    expect(section).toContain("jede\n    Datei wird am siebten Tag danach automatisch gelöscht");
    expect(items).toHaveLength(8);
  });

  it("is in the record with the same four fields and no new purpose", () => {
    expect(record).toContain("**The access log's derived fields** (data-steward ruling of 2026-12-17");
    for (const field of ["verified search or AI crawler", "published ranges of the operator", "(search engine, crawler, SEO tool or none)", "at most 14 days old", "They add no purpose and no source"]) {
      expect(record, field).toContain(field);
    }
  });
});
