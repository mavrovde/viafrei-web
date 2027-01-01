/** What a News entry is: its facts, and its words per language. */
import type { Lang } from "../site/pages.js";

/**
 * Plans (`kind: "plan"`): an open issue the OWNER has labelled `planned` on
 * GitHub (the label exists since 2026-10-12; only the owner applies it). A plan
 * says "planned" and promises no date: `release` is null, it carries NO credit
 * lines (nothing of the source is served yet, so nothing is attributed), and
 * its `ask` is a real question the named tool will answer once it ships; `date`
 * is the day the plan was listed. When its issue ships, the entry is removed or
 * becomes a "new" entry with its release, date and credits; when the label is
 * taken off, it is removed. `scripts/news-plans.ts` (run by the lead at a
 * release; it calls `gh`, so never in a test) lists the `planned` issues with
 * no entry here and every plan entry whose issue is closed or unlabelled.
 *
 * `better`: something that was there works better now (fewer refused pages, a missing answer that is said). It names no
 * source and no release, only its day, and stands in its own part of the page.
 */
export const NEWS_KINDS = ["new", "better", "plan"] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

export type NewsText = {
  readonly title: string;
  readonly body: string;
  /** The ready-made question for an assistant connected to ViaFrei. */
  readonly ask: string;
};

/** What an entry is, without its words. */
export type NewsFacts = {
  /** The permalink anchor: lower-case, digits and hyphens. */
  readonly id: string;
  readonly kind: NewsKind;
  /** `YYYY-MM-DD`: the day of an entry's release, or the day a visitor could first see it; a plan's listing day. */
  readonly date: string;
  /** The release that shipped it; null for a plan, which promises none, and for what no single release brought. */
  readonly release: string | null;
  readonly issue: number;
  /** Register ids from `catalogue.credits`, rendered as the entry's source lines. Empty for a plan and for what works better. */
  readonly credits: readonly string[];
  /** The tool that answers `ask`. */
  readonly tool: string;
  /**
   * The proper names its words keep as they are written in Germany, in whichever languages do: operators, squares, a
   * town that few languages have a name of their own for. A page marks them as names (`translate="no"`).
   */
  readonly names?: readonly string[];
};

export type NewsEntry = NewsFacts & { readonly text: Partial<Record<Lang, NewsText>> };
