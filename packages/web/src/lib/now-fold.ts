/**
 * #1177 (owner 2026-11-05, decision 1): which panels of "Deutschland jetzt" fold on a phone, and how. A group stands as
 * its heading and its first panel; every other panel is a fold of its own, "… anzeigen", that the wide stylesheet opens
 * from 601 px up. Data-steward ruling FS-2026-11-06: a panel folds whole inside its own tile (FS1, FS4); a fragment
 * that is not one section folds whole the same way. The fuel tile never folds (FS5). A panel folds whatever its state:
 * a failed read folds the same as an answered one (its tile keeps its `is-error` class inside the fold).
 */
import { foldTile, foldWhole, type PageHeadLang } from "@viafrei/design";
import { hasRows } from "./card-rows.js";

/** A panel of the band: its tile id and its fragment. */
export type NowPanel = { readonly id: string; readonly html: string };

/** Whether the band's `i`-th panel of a group folds: every panel after the first that lists no row (owner 2026-12-22, `hasRows`), the fuel tile never. */
export const nowPanelFolds = (p: NowPanel, i: number): boolean => i > 0 && p.id !== "fuel" && !p.html.includes("credit--fuel") && !hasRows(p.html);

/** A panel folded whole under `labelHtml` (already escaped): inside its own section, or the whole fragment when it is not one. */
export const nowFolded = (lang: PageHeadLang, html: string, labelHtml: string, cls: string): string => foldTile(lang, html, labelHtml, cls) ?? foldWhole(lang, html, labelHtml, cls);
