/** The folds of a card: a native `<details>`, so each opens without a script. */
import { esc } from "@viafrei/design";

/** What a card hides behind its line: `summary` and `body` are markup, `cls` a class of the fold's own. */
export const moreFold = (summary: string, body: string, cls = ""): string =>
  `<details class="pcard__more${cls === "" ? "" : ` ${cls}`}"><summary class="pcard__moresum">${summary}</summary><div class="pcard__morebody">${body}</div></details>`;

/** The words the pager's script says while it loads a step. */
type StepWords = { readonly loaded: string; readonly refreshed: string; readonly failed: string };

/**
 * A step of a list the pager's script loads (`next`: the fragment it asks) and which without a script is a link
 * (`href`). `data-deps`: a person's reading, which the card refresh keeps. All given as text.
 */
export const stepFold = (label: string, next: string, href: string, w: StepWords): string =>
  `<details class="pcard__more pager" data-deps="1" data-more="${esc(next)}" data-loaded="${esc(w.loaded)}" data-refreshed="${esc(w.refreshed)}" data-failed="${esc(w.failed)}">` +
  `<summary class="pcard__moresum">${esc(label)}</summary><div class="pcard__morebody"><a href="${esc(href)}" rel="nofollow">${esc(label)}</a></div></details>`;
