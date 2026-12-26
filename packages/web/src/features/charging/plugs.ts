/** The plugs of a charging point, read from the API's labels: a label no plug is named by is none (nothing inferred from the power). */
import { esc } from "@viafrei/design";
import { BLOCKS_COPY } from "../../blocks/copy.js";
import type { Lang } from "../../site/pages.js";

export const CONNECTORS = ["ccs2", "type2", "chademo", "mcs"] as const;
export type Connector = (typeof CONNECTORS)[number];
const CONNECTOR_LABELS: Readonly<Record<Connector, readonly string[]>> = {
  ccs2: ["ccs2", "ccs", "combo"],
  type2: ["typ2", "type2"],
  chademo: ["chademo"],
  mcs: ["mcs"],
};
export const CONNECTOR_NAME: Readonly<Record<Connector, string | null>> = { ccs2: "CCS2", type2: null, chademo: "CHAdeMO", mcs: "MCS" };
const labelKey = (label: string): string => label.replace(/\s+/gu, "").toLowerCase();
export function connectorsOf(labels: readonly string[]): Connector[] {
  const held = new Set(labels.map(labelKey));
  return CONNECTORS.filter((c) => CONNECTOR_LABELS[c].some((v) => held.has(v)));
}
/** A plug's label: Type 2 in the page's spelling, every other plug by its own name. */
export const plugHtml = (lang: Lang, p: Connector): string => {
  const name = CONNECTOR_NAME[p];
  return name === null ? esc(BLOCKS_COPY[lang].energy.type2) : `<span translate="no">${esc(name)}</span>`;
};
