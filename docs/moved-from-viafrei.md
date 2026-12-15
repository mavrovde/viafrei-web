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
- `pin-skew`: the shell is newer than the pinned reference image (`digest` in `images.pin`).

`test/moved.test.ts` holds this table equal to the markers and the `exclude` list of
`vitest.config.ts`. A skip without a marker fails, and so does a marker missing from this table.
When a pin bump settles a `pin-skew` case, un-skip it and remove its row.

<!-- skips:begin -->
| file | marker | skipped | why |
|---|---|---|---|
| `packages/design/test/http-idle.test.ts` | cross-repo | 1 | Traefik's idle timeout the shared keep-alive outlasts — the private deployment's configuration |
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
| `packages/web/test/motorway-filter.test.ts` | pin-skew | 3 | the shell's `speed` kind, newer than the reference image pinned when it was written; the pin has moved past it since, so these cases are due to be un-skipped |
| `packages/web/test/news.test.ts` | cross-repo | 2 | the main application's CHANGELOG (private) |
| `packages/web/test/overload.test.ts` | cross-repo | 7 | the edge's rate zones, the host's pass key, the crawler ranges' generator — the private deployment's configuration |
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

## What still reads the pinned reference image

Some unit tests, the browser suite's harness and a few scripts (`packages/web/scripts/budget.ts`,
`packages/web/scripts/generate-register.ts`, `scripts/visual-container.sh`) still import the compiled
packages of the private reference image, extracted by `scripts/pinned-app.sh` into `.pinned/`. They
hold the site's output equal to the earlier renderer's; they go as those comparisons retire, and
`scripts/pinned-app.sh` and `scripts/pinned-types.mjs` with them. To list them:

```bash
git grep -lE '\.pinned/app|pinned-source|@viafrei/(digest|ingest|mcp|status)'
```

The byte-identical source copies `packages/web/src/site/slug.ts` and `packages/web/src/lib/log-mask.ts`
are no longer checked against their originals here.
