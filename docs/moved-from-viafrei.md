# Moved here, and what is still skipped

The site shell, its design package and the UI gates moved into this repository from ViaFrei's main
application repository (private) in November 2026, under
[viafrei-web#2](https://github.com/mavrovde/viafrei-web/issues/2), and a second pass under
[viafrei-web#53](https://github.com/mavrovde/viafrei-web/issues/53). The copy was proved by a route
diff: every route of `scripts/site-pages.txt` (431 at the time) rendered the same from this
repository's image as from a build of the source. Since then the pages have moved from the retired
digest service's fragments to viafrei-api.

What is left of that history is the list below: tests that cannot be decided in this repository.

## Skipped here, and why

A test that cannot be decided here is skipped where it stands, with a marker on the line above:

- `cross-repo(<repo>)`: its other side lives in another repository, most of them private (the
  deployment's edge, host and job configuration, and the main application).
- `pin-skew`: the shell is newer than the app release its recorded answers come from
  (`APP_REFERENCE_RELEASE` in `packages/web/test/app-reference.ts`).

`test/moved.test.ts` holds this table equal to the markers and the `exclude` list of
`vitest.config.ts`. A skip without a marker fails, and so does a marker missing from this table.
When a new recording settles a `pin-skew` case, un-skip it and remove its row.

<!-- skips:begin -->
| file | marker | skipped | why |
|---|---|---|---|
| `packages/design/test/http-idle.test.ts` | cross-repo | 1 | Traefik's idle timeout the shared keep-alive outlasts — the private deployment's configuration |
| `packages/web/test/app-facts.test.ts` | cross-repo | 1 | the retired app's compiled packages, which a recording run alone reads (`scripts/record-app-reference.sh`) |
| `packages/web/test/automation-edge.test.ts` | cross-repo | 2 | the edge's crawler map and card-fragment limits — the private deployment's configuration |
| `packages/web/test/brand.test.ts` | cross-repo | 2 | the main application's README and project briefs (private) |
| `packages/web/test/budget.test.ts` | cross-repo | 1 | production's compose switches — the private deployment's configuration |
| `packages/web/test/clarity-717.test.ts` | cross-repo | 2 | production's compose file and its template — the private deployment's configuration |
| `packages/web/test/contract-992.test.ts` | cross-repo | 1 | the main application's CHANGELOG and MCP catalogue generator (private) |
| `packages/web/test/discovery.test.ts` | cross-repo | 4 | the main application's catalogue generator (1); the edge's well-known routes and per-network budgets (3) — the private deployment's configuration |
| `packages/web/test/error-log.test.ts` | cross-repo | 1 | a byte-identical copy of an ingest source file the image ships compiled |
| `packages/web/test/gzip-front.test.ts` | cross-repo | 1 | the edge's compression directives — the private deployment's configuration |
| `packages/web/test/identity-placeholder.test.ts` | cross-repo | 1 | the deploy's placeholder rule — the private deployment's configuration |
| `packages/web/test/map-platform.test.ts` | cross-repo | 2 | the edge's Accept-CH and cache key — the private deployment's configuration |
| `packages/web/test/motorway-716.test.ts` | cross-repo | 3 | TypeScript source text of the retired digest (G5.7, G5.8); production's compose (G5.1) — the private deployment's configuration |
| `packages/web/test/motorway-around.test.ts` | cross-repo | 1 | TypeScript source text of the retired digest |
| `packages/web/test/news.test.ts` | cross-repo | 2 | the main application's CHANGELOG (private) |
| `packages/web/test/overload.test.ts` | cross-repo | 3 | the deploy's resolver, the edge's list of range-checked claims, the crawler ranges' generator — the private deployment's configuration |
| `packages/web/test/pages-content.test.ts` | cross-repo | 2 | the MCP server's golden prompts and catalogue |
| `packages/web/test/place-ampel-filter-1085.test.ts` | cross-repo | 1 | TypeScript source text of the retired digest |
| `packages/web/test/place-fuel-1065.test.ts` | cross-repo | 1 | the edge's answers on the route — the private deployment's configuration |
| `packages/web/test/privacy-errors.test.ts` | cross-repo | 5 | the error collector, its timer, the deploy and the backup — the private deployment's configuration |
| `packages/web/test/privacy-location.test.ts` | cross-repo | 1 | the edge's access-log switch for /fragment/spot — the private deployment's configuration |
| `packages/web/test/privacy-status.test.ts` | cross-repo | 1 | the backup and rollup jobs (the status page's public smoke is retired with the page) — the private deployment's configuration |
| `packages/web/test/privacy-visitors.test.ts` | cross-repo | 1 | the log rotation and its deploy gate — the private deployment's configuration |
| `packages/web/test/slug.test.ts` | cross-repo | 1 | a byte-identical copy of an ingest source file |
| `packages/web/test/station-near-1182.test.ts` | cross-repo | 2 | the edge's access-log format — the private deployment's configuration |
| `packages/web/test/station-page-246.test.ts` | cross-repo | 1 | the edge's access-log marker — the private deployment's configuration |
| `packages/web/test/place-asks.test.ts` | cross-repo | file | the MCP server's site-examples fixture |
<!-- skips:end -->

## What the retired app still answers

No test, gate, script or CI job here reads the retired main application (`viafrei-app`) any more
(viafrei-web#53). Where a test held the site equal to the earlier renderer, it now reads that
renderer's recorded answers:

- `packages/web/test/app-reference.ts` replays, per calling file, what each call into the app
  answered (`packages/web/test/fixtures/app-reference/`, gzipped JSON), keyed by the call's
  arguments; a call that was never recorded fails, it is never guessed. The app's SQL and its internal
  notes (the registers' `note`, `evidence` and `reason`, links into its private repository, pending
  rulings) are kept as hashes only, and `app-reference-public.test.ts` fails on any recording that
  holds either.
- `packages/web/test/app-source.ts` reads the recorded excerpts of the app's source text
  (`packages/web/test/fixtures/app-facts.json`).

Both name the release they come from, `APP_REFERENCE_RELEASE`. `scripts/record-app-reference.sh
<image ref>` is the one place that reads the app's image, to regenerate them; it needs a registry
login and is never run by a gate. `.pinned/` now holds the public database image's migrations alone
(`scripts/pinned-database.sh`). The outlines of the retired app's
pages (`packages/web/test/fixtures/todays-*-outline.json`) stay as recorded: their recorders went with
the renderers they read. To check nothing else imports the app (the lint self-tests' own fixtures aside):

```bash
git grep -nE "(from |import\()['\"](@viafrei/(digest|ingest|mcp|status)|[./]*\.pinned/app)" -- packages scripts
```

The byte-identical source copies `packages/web/src/site/slug.ts` and `packages/web/src/lib/log-mask.ts`
are no longer checked against their originals here.
