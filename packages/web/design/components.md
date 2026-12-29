# The component contract

What each building block of the site is for, its states and its class names. The styles stand in
`packages/web/src/styles/site/` and read the tokens of `packages/design/tokens.css` and nothing else; the words stand in
`packages/web/src/i18n/`, one catalogue per language; the credit lines come from the register, never from here.

How the pages look is held by the visual baselines in `packages/web/e2e/__screenshots__/linux/`
([RELEASING](../../../docs/RELEASING.md#visual-baselines)). The pictures in `packages/web/design/preview/` show the
first version of the home, as it moved here in November 2026, and are not renewed with every change.

## The system in five lines

1. **Answer first, proof second, setup third.** The page answers the question, shows the live figures behind it, and
   only then says how to connect an assistant.
2. **One accent.** The motorway sign's blue (`--accent`, `--sign-bg`) carries every action and every link; the sign's
   yellow (`--sign-hi`) marks single words and badges, as on a road sign.
3. **System type only:** `system-ui`, tabular figures, `hyphens: auto` with the page's `lang`, `hyphens: manual` on
   every legal line.
4. **Colour is never the only signal.** Each state has a word and a shape; focus is a ring; `forced-colors` and print
   are styled.
5. **Calm by spacing, not by decoration.** Motion is off under `prefers-reduced-motion`.

The server renders a page, and links, `<details>` and GET forms work without JavaScript. A script adds the refresh in
place, late blocks, the suggestions and the map.

## Components

### Button

The filled action (`.btn--primary`) and the quiet ones beside it (`.btn`). `.btn--on-sign` is white on the blue band,
`.btn--sm` the small one in the header and in cards. A label is not hyphenated.

### Chip

A short statement (`<ul class="chips">`, `<li class="chip">`), or a choice in a filter bar.

### Sign

The motorway sign in the hero: one road's answer (`packages/web/src/components/Sign.astro`: `.sign` > `.sign__panel`,
`.sign__label`, `<figcaption class="sign__meta">`). While it shows live data
it has the states of a tile.

**Route shield**, `.shield`: the motorway's number, white on blue, `aria-label="A 8"` for the spoken form.

### Tile: the tile contract

One figure, the moment it was seen, its state, and the credit lines that permit it. The builder is `tileShell` in
`packages/design/src/html.ts`; the states are `TILE_STATES` in `packages/design/src/tile.ts`.

- `.tile__head`: the title and the **age pill** `.age` (`.age__dot`, hidden from screen readers, `.age__state` with the
  word, and the time);
- `.tile__figure` with `.tile__num`: the figure, or a dash;
- `.tile__note`: the state's sentence;
- `.tile__foot`: one `.credit` per source.

| class | what it means | dot | figure |
|---|---|---|---|
| `is-ok` | current | pulsing circle | shown |
| `is-stale` | no longer fresh | square | kept, muted |
| `is-empty` | no data: an empty answer is an answer, not a fault | dash | a dash |
| `is-error` | not readable just now | triangle | a dash, never an old figure as a new one |

The words are `tile.<state>` of the catalogues. There is no other state: `is-loading` belongs to the placeholder of a
card that is not filled yet (`packages/web/src/lib/fill.ts`; `packages/web/test/tile-states.test.ts` holds it there).

`ok` turns to `stale` by age; `empty` and `error` are states of the source, never of age. A figure is not rounded, and no
`data-` attribute carries one. No tile is shown without its credit line.

### Report row

One road message: `<li class="report">` with a modifier for its kind, its `.shield`, `.report__kind` with a glyph before
the word, the place and the time.

### Disclosure

`<details class="disclosure">` with `summary.disclosure__summary` and `.disclosure__body`; `.disclosure--plain` has no
border, for use inside a card.

### Fold

`<details class="fold">`, closed on a phone and open on a wide screen with one markup and no script. A credit line never
folds away from data in view: a tile's or a card's credit lines fold only WITH its data, the summary then names every
publisher (`.fold__sources`), and a line beside data that stays in view stays in view too. The fuel tile and the fuel
card are never folded. The code is `packages/design/src/fold.ts`, which names the rulings.

### Credit line

The sentence that permits the figure beside it: `<p class="credit" lang="de">`, in a list `<ul class="credits">`;
`.credit--note` is the note on fuel prices beside the Tankerkönig line. The lines come from
`packages/web/src/generated/register.json`, a copy of the register that `packages/web/test/register-copy.test.ts` holds
equal, and from the API's answers. The ten rules below bind them.

### Consent

The question about analytics (section 25 TDDDG): a bar on a page with analytics; on a page without, only the
settings dialog that the footer opens (`packages/web/src/components/ConsentHost.astro`, `packages/web/src/analytics/consent-ui.ts`). The answer is remembered
in the browser. Before consent nothing of a third party is loaded; after a no, nothing is sent. The privacy page holds
the way back (`packages/web/src/components/ConsentWithdraw.svelte`).

### Language list

`packages/web/src/components/LanguageList.astro`: plain links to the same page in every language of `LIVE_LANGS`
(`packages/web/src/site/pages.ts`), each in its own script and `lang`, the current one `aria-current="page"`. In the
header and the footer it is a `<details>` menu.

## The ten credit-line rules (data-steward ruling on D4, 2026-10-02)

The code cites them by number. Verbatim from the ruling, numbered as it numbers them:

1. **Verbatim, German, whole.** The line is copied from `LICENCE_CATALOGUE` at
   render time — never retyped into a template, never translated, abbreviated,
   truncated or ellipsised, and never placed in an i18n catalogue. It keeps
   `lang="de"`.
2. **Link where the licence wants one.** Where the register supplies a URL the
   line renders as an anchor (the existing `attributionLine()` shape). Per-tile
   lines must use the linked form, Tankerkönig most of all.
3. **No tile renders without its line.** Not a style rule but a render-time
   invariant, asserted per tile in a test: if `presentableSource` /
   `fuelAttribution` returns nothing, the tile does not render. The line stays
   in the default view — not inside `<details>`, not a tooltip, not behind a
   tab.
4. **One line per SOURCE, not a cap of one per tile.** A tile fed by several
   sources (charging: CC BY 4.0 master plus CC0 status; the road picture:
   Autobahn plus BASt plus VIZ.NRW) carries each contributing source's line on
   that tile. “Per tile” must never become “at most one”.
5. **A tile may only name what its own lines cover.** A figure or a name whose
   source is not on that tile is a licence defect, not an untidy string (the
   `mayNameJunction` rule generalises to every tile).
6. **MTS-K stays attached to fuel.** Note beside the line on the fuel tile,
   German only, verbatim, plus an unrestricted Nutzerkreis and no cross-source
   fuel figure.
7. **DWD: one form or the other, chosen by what the tile does to the text** —
   Quellenvermerk for unaltered warnings, the “zusammengefasst” form for a
   summary, and for a changed amtliche Wetterwarnung the beigegebener
   Quellvermerk is deleted.
8. **OSM tiles keep the § 4.6 offer reachable** from the page the tile is on.
9. **A page-level sources list may remain, but only as a duplicate** — it may
   not be the only carrier of any line, and it may not state one licence for
   the whole page.
10. **Register first, code second.** D4 moves no string;
    `attribution-agreement.test.ts` keeps `LICENCE_CATALOGUE` and `ATTRIBUTION`
    in step, and any string a tile needs that the register has not got is a
    blocker, not a placeholder.

## What a page must not carry

Nothing of a third party before consent, no font file, no live figure in a `data-` attribute, no legal line that is not
the register's. The weight limits are in `packages/web/scripts/budget.ts`, with their reasons, and are measured before
every release.
