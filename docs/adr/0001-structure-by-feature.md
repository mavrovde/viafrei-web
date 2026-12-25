# 1. Structure by feature

Status: accepted, 25 December 2026 ([#335](https://github.com/mavrovde/viafrei-web/issues/335))

## Today

The code is sorted by the kind of file: `pages`, `layouts`, `components`, `blocks`, `lib`, `site`, `home`, `api`.
One subject is spread over all of them; a station page is `pages/`, `lib/station-page.ts` and `blocks/station-page.ts`.

- `lib` and `blocks` import each other (149 and 70 times). 39 files form one import cycle at run time.
- 24 files are longer than 500 lines. `blocks/place-cards.ts` holds reads, decisions and HTML of 20 cards.
- A card's frame (title, age, rows, folding, credit) is written in several places.
- Small helpers are copied: `isObj` 57 times, `num` 22 times, HTML escaping 11 times.
- Many browser scripts are text inside TypeScript, so no compiler or linter reads them.

## Decision

```
pages  ->  features/<name>  ->  shared  ->  platform
             read -> view -> render
```

| part | holds | may import |
|---|---|---|
| `pages/`, `layouts/` | routes: which features a page shows, status, headers | everything below |
| `features/<name>/` | one subject: motorway, place, station, charging, fuel, parking, roads, state, news, search, home, map | `shared`, `platform`; another feature only through the register |
| `shared/` | card, pager, credits, map drawing, HTML, texts and formats per language, reading JSON, HTTP answers without a body | `platform`, `packages/design`; it knows no feature |
| `platform/` | API client and cache, settings, log, overload, security | itself |

Inside a feature:

- `read.ts` asks the API. It is the only file that knows paths and parameters.
- `view.ts` turns the answer into a view model: plain data in the page's language, no HTML, no clock and no
  settings of its own (both are arguments). The decisions and most tests are here.
- `render.ts` prints a view model and decides nothing.
- `client/` holds its browser scripts as typed functions, turned into text at build time, as the location script
  already is.
- `index.ts` is what others may use.

**One card contract.** A card is a value: id, title, state (`rows`, `none`, `notCovered`, `notAnswered`), age, rows,
folding, credits. One function prints it. Nothing cuts finished HTML apart again.

**One register.** It lists the cards: id, feature, read, view, render, the page kinds that show it, and its place on
the page. A place page is the register's cards in order, so a feature shows another's card without importing it.

**One API client.** Time limits, keeping, sharing of equal requests and errors are there only. Answer types come from
the pinned contract.

**One settings module.** `process.env` is read nowhere else. Every limit stays a validated setting.

**One formatter per language.** Number, price, distance, date, span, age, and the one function for "original or
translation".

## What the real code changed in the first idea

- "No feature imports another" does not hold for a place, station or motorway page: they show parking, charging and
  roads. Hence the register.
- Pages are streamed and late cards arrive as fragments. The card value is therefore also the unit of a fragment.
- `site/` is both shared (languages, page map) and content (terms, examples). It is split.
- Styles stay plain files. A feature's rules move only where the page budget stays as it is.

## What we do not do

No new framework, no dependency injection container, no class hierarchy, no state library. No feature gets a file it
does not need.

## The way there

1. Dead code out, then the shared helpers.
2. A lint in CI holds the arrows above and the limit of 500 lines. It starts with a list of today's exceptions; the
   list may only get shorter.
3. Charging first, end to end: a page, a card, a filter, a map and a browser script, about 1,500 lines.
4. The other features one by one. Files move unchanged in one commit; changes follow in the next.
5. API access, settings and browser scripts.

Each step is one pull request. The recorded pages stay equal byte for byte, unless the pull request names the change.

## Consequences

A new card is one folder and one line in the register; a new language is one entry and its files. For some weeks old
and new structure stand side by side. The lint's list shows how much is left.

`docs/` gets "how to add a card, a page, a language" with the example feature, proven by doing it.
