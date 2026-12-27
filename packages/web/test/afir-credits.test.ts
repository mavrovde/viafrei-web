/**
 * Every AFIR operator's credit on its charging page (the AFIR operator issues' "Credit visible" AC), driven by the
 * register and never by a hand list: the table is the API's register as recorded (`listSources`, every `afir_*`
 * family of test/fixtures/api-snapshots), each row put on the recorded site answer (`getChargingSite`) as the API
 * emits it in `meta.attribution`. Each family's own line renders word for word in the page's sources, with its
 * licence link where the register names one, beside the page's freshness stamp; a site nearby whose family the
 * answer does not credit is no row of the page and no line of its sources.
 */
import { all, first, text } from "@viafrei/design/testing";
import { describe, expect, it } from "vitest";
import { renderChargingPage } from "../src/features/charging/page.js";
import type { BlockRead } from "../src/blocks/common.js";
import { tt } from "../src/home/copy.js";
import { metaOf } from "../src/shared/answer-meta.js";
import { snapshotOf } from "./api-mock.js";

type Row = { family: string; domain: string; publisher: string; attribution: string; licence: string | null; licenceUrl: string | null; shareAlike: boolean; termsUrl: string | null; sourceUrl: string | null; dataAsOf: string | null; staleAfterS: number | null };
type Env = { data: Record<string, unknown>; meta: Record<string, unknown> & { generatedAt: string } };
const snap = <T>(id: string): T => {
  const s = snapshotOf<T>(id);
  if (s === undefined) throw new Error(`no recorded ${id}`);
  return s;
};
const REGISTER = snap<{ data: Row[] }>("listSources").data.filter((r) => r.family.startsWith("afir_"));
const NOW = new Date(snap<Env>("getChargingSite").meta.generatedAt);
const SLUG = "beispiel-koeln-ludwigstr-6-qwertzuiop";

/** A register row as an answer's credit (`meta.attribution`): the register's `attribution` is the answer's `text`. */
const creditOf = (r: Row) => ({ family: r.family, domain: r.domain, publisher: r.publisher, text: r.attribution, licence: r.licence, licenceUrl: r.licenceUrl, shareAlike: r.shareAlike, shareAlikeOffer: null, termsUrl: r.termsUrl, sourceUrl: r.sourceUrl });

function read(e: Env, credits: readonly Row[]): BlockRead {
  const meta = metaOf({ ...e.meta, attribution: credits.map(creditOf), freshness: credits.map((r) => ({ family: r.family, dataAsOf: r.dataAsOf, ageS: 60, staleAfterS: r.staleAfterS, stale: false, lastCheckedAt: r.dataAsOf })) });
  if (meta === null) throw new Error("the answer's meta does not parse");
  return { data: e.data, meta, heldMs: 0, stale: false };
}

/** The recorded site answer as `family`'s site. */
function siteOf(family: string): Env {
  const s = snap<Env>("getChargingSite");
  return { ...s, data: { ...s.data, sourceFamily: family, slug: SLUG } };
}

const sourcesOf = (html: string) => first(html, "footer.energypage__src");

describe("the register's AFIR families", () => {
  it("are read from the recorded register, not typed here", () => {
    expect(REGISTER.length).toBeGreaterThan(50);
    expect(new Set(REGISTER.map((r) => r.family)).size).toBe(REGISTER.length);
  });

  it("each names a licence URL (viafrei-database 0404: every served label resolves)", () => {
    expect(REGISTER.filter((r) => r.licenceUrl?.startsWith("https://") !== true).map((r) => r.family)).toEqual([]);
  });
});

describe.each(REGISTER.map((r) => [r.family, r] as const))("%s", (_family, row) => {
  it("its own line, word for word, in the page's sources, with its licence link and the page's stamp", () => {
    const html = renderChargingPage("de", { site: read(siteOf(row.family), [row]), slug: SLUG, location: null, near: null }, NOW);
    expect(html).not.toBeNull();
    const foot = sourcesOf(html!);
    expect(foot, "the page has its sources").not.toBeNull();
    // the whole line: the register's attribution word for word, then its licence link, and nothing else
    expect(all(foot!, ".credit").map(text)).toContain(`${row.attribution} · ${tt("de", "tile.licenceText")}`);
    expect(row.licenceUrl).toMatch(/^https:\/\//);
    expect(all(foot!, "a.credit__licence").map((a) => a.attrs.href)).toContain(row.licenceUrl);
    expect(all(html!, "p.energypage__stand").map(text).join("")).not.toBe("");
  });
});

describe("a family the answer does not credit", () => {
  it("a site nearby of it is no row of the page and no line of its sources", () => {
    const [own, other] = REGISTER;
    const near = snap<Env>("listChargingOptions");
    const rows = (near.data as unknown as Record<string, unknown>[]).slice(2, 4);
    rows[0] = { ...rows[0], sourceFamily: other!.family, slug: "beispiel-a-asdfghjkla", distanceM: 120 };
    rows[1] = { ...rows[1], sourceFamily: "afir_zz_unregistered_stat", slug: "beispiel-b-yxcvbnmlkj", distanceM: 80 };
    const nearRead = read({ ...near, data: rows as unknown as Record<string, unknown> }, [other!]);
    const html = renderChargingPage("de", { site: read(siteOf(own!.family), [own!]), slug: SLUG, location: null, near: nearRead }, NOW)!;
    expect(html).toContain("beispiel-a-asdfghjkla");
    expect(html).not.toContain("beispiel-b-yxcvbnmlkj");
    expect(html).not.toContain("afir_zz_unregistered_stat");
    expect(text(sourcesOf(html)!)).toContain(other!.attribution);
  });
});
