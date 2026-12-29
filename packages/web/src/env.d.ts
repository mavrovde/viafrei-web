/// <reference types="astro/client" />

// What the middleware hands every page (#375 A6). Declared here because
// `Astro.locals` is typed through this global and nowhere else.
declare namespace App {
  interface Locals {
    /** The per-request CSP nonce — the only way a `<script>` may run on this site. */
    nonce: string;
    /** The GA4 measurement id from the environment, or undefined: with none set, no script at all. */
    googleTag: string | undefined;
    /** #717: the Clarity project id when Clarity is configured and switched on, else undefined. */
    clarityId: string | undefined;
    /** #717: set by `Base.astro` when this page runs Clarity (an island page, never a motorway page); the CSP names Clarity's origins only then. */
    clarityPage?: boolean;
    /** Set by a component that renders our own inline script (the home's board, #404): the CSP then allows nonce'd scripts without a tag. */
    hasScript?: boolean;
    /** Set by the first live fuel example of a page (`FuelLive.astro`): the slots' one script is printed once. */
    fuelexScript?: boolean;
    /** Set by the first part of a page that prints the page's clock (`Ages.astro`, the motorway pages' filter bar): it is printed once. */
    agesScript?: boolean;
    /** Set by a page that carries a GET form to this origin (the motorway filter, #716): the CSP then says `form-action 'self'`. */
    hasForm?: boolean;
    /** The road-sign kinds already drawn on this page: a later sign of the same kind is a `<use>` of the first (`RoadSign.astro`). */
    signsDrawn?: Set<string>;
    /** #989: the flag sprite is on this page already — the first language list draws it, every flag is a `<use>` of it (`LanguageList.astro`). */
    flagsDrawn?: boolean;
    /** #944: the User-Agent reduced to android | ios | other, first thing in the middleware; the only form of it any page reads. */
    mapPlatform: "other" | "android" | "ios"; // @viafrei/design's MapPlatform (an ambient file imports nothing)
    /** #1166: where this request's two-second digest budget ends (epoch ms, `lib/page-budget.ts`), opened first thing in the middleware (a page rendered without it, as in a test, reads under its own deadlines alone). */
    budgetEndsAt?: number;
    /** #1205 review B1: set by a render that read the visitor — the request's address, the GeoIP file, a near-IP or around block, the fuel board's withholding — so it is never held for a crawler (`lib/page-held.ts`). */
    perVisitor?: boolean;
    /** Set by `objectPage` for an address without a page: what the 404 page (`pages/[lang]/404.astro`) says and its code. */
    // eslint-disable-next-line @typescript-eslint/consistent-type-imports -- an ambient file imports nothing: an import statement would make it a module
    noPage?: import("./lib/page-answer.js").NoPageWords | undefined;
    /** Set by `objectPage` for an object its source no longer lists: since when; said under the page's H1 (`PageHead.astro`). */
    lastReportedAt?: string | undefined;
    /** Set by a page whose content may be shown for a time only: how long, in ms, the copy held of it for a crawler may be replayed (`lib/page-held.ts`). */
    copyMaxAgeMs?: number | undefined;
    /** The header's own location island (`Header.astro`), written right after the page's H1 by the first `PageHead` or `Hero` that takes it, else at the end of `<main>` (`lib/header-island.ts`). */
    headerIsland?: string | null;
    /** The whole sheet's address until a page head links it (`lib/header-island.ts`). */
    sheet?: string | null;
    /** True on a lab page type (`Base.astro`'s `firstScreen`): the sheet is fetched after the first paint (`lib/late-sheet.ts`). */
    sheetLate?: boolean;
    /** True where the late hold also waits for the page's late scripts (`lib/late-sheet.ts`, `WEB_LATE_HOLD_GATE_PAGES`). */
    sheetGate?: boolean;
    /** The stylesheet `Base.astro` preloads in its head, null on a lab page type: the page's `Link` header (`lib/early-hints.ts`). */
    preloadSheet?: string | null;
  }
}
