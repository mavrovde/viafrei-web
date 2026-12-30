/** The CC BY-SA delay layer (`getMapRailDelays`), kept apart from every other layer and credited by its own lines. */
import { type BlockRead, contextOf } from "../../blocks/common.js";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import { sourcesLineHtml, unsaidOf } from "../../lib/sources-line.js";
import { creditsOf } from "../../shared/credit-lines.js";
import { escQuoted } from "../../shared/html.js";
import { isObj } from "../../shared/json.js";
import type { Lang } from "../../site/pages.js";

export const SA_LICENCE = "CC BY-SA 4.0";
/** The dataset the share-alike notice names when no credited text quotes one. */
const SA_DATASET = "DELFI-Realtime SIRI ET";

/** A station of the layer: `[slug, state, label]`. */
type Delay = readonly [slug: string, state: "late" | "bad", label: string];

/** The stations of the answer; null when one is not a station's page and state. */
function delaysOf(items: readonly unknown[]): readonly Delay[] | null {
  const rows = items.map((it): Delay | null => {
    const { slug, state, label } = isObj(it) ? it : {};
    if (typeof slug !== "string" || !/^[a-z0-9-]+$/u.test(slug) || (state !== "late" && state !== "bad") || typeof label !== "string") return null;
    return [slug, state, label];
  });
  return rows.every((x) => x !== null) ? rows : null;
}

/**
 * The layer's share-alike notice in the page's language: the dataset is the first one a credited text quotes („…“). The
 * API's own `data.lines` carries the notice in German or English only, so the site writes it from its own words.
 */
function saNoticeHtml(lang: Lang, texts: readonly string[]): string {
  const dataset = texts.map((x) => /„([^“]+)“/u.exec(x)?.[1]).find((x) => x !== undefined) ?? SA_DATASET;
  const licence = `<a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license">${SA_LICENCE}</a>`;
  return `<p class="tile__licence">${escQuoted(BLOCKS_COPY[lang].lmap.saLicence).replace("{db}", () => `<span lang="de">${escQuoted(dataset)}</span>`).replace("{licence}", () => licence)}</p>`;
}

/**
 * The layer's payload: its licence, its stations and its credit block, the notice and then a line per family the answer
 * credits; a layer drawing no station credits nothing. Null when the answer does not hold: another licence, `lines` no
 * text, stations without a share-alike family to credit them by, or a row that is no station.
 */
export function saLayerOf(lang: Lang, r: BlockRead): string | null {
  const d = isObj(r.data) ? r.data : {};
  if (d["licence"] !== SA_LICENCE || typeof d["lines"] !== "string" || !Array.isArray(d["items"])) return null;
  const stations = delaysOf(d["items"]);
  const from = r.meta.attribution;
  if (stations === null || (stations.length > 0 && !from.some((a) => a.shareAlike))) return null;
  const credits = stations.length === 0 ? "" : sourcesLineHtml(lang, unsaidOf(from.length, creditsOf(contextOf(lang, r), from)) + saNoticeHtml(lang, from.map((a) => a.text)));
  return JSON.stringify({ license: SA_LICENCE, stations, credits });
}
