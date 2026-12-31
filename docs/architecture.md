# How the site is built

viafrei.de is one server-rendered web application. It reads no database. Everything live on a page
(a motorway's traffic, fuel prices, departures) is read from [viafrei-api](https://github.com/mavrovde/viafrei-api)
on the server, rendered into the page and sent.

```
browser ──► the edge ──► the shell (this repository, port 8792)
                              │  server-side reads, each with a deadline, through a cache
                              ▼
                         viafrei-api ──► the database
```

## The parts

| part | where | what it does |
|---|---|---|
| the shell | `packages/web` | an [Astro](https://astro.build) server application on Node. The scripts in the page are small and written for it; one control, the withdrawal of consent on the privacy page, is a [Svelte](https://svelte.dev) island |
| the page map | `packages/web/src/site/pages.ts` | the one list of pages, their path in each language and their place in the navigation |
| the routes | `packages/web/src/pages/` | one file per route: the pages, the sitemaps, `robots.txt`, `llms.txt`, `/healthz`, and the same-origin `/fragment/*` routes the page's scripts fill late blocks from |
| the copy | `packages/web/src/i18n/*.json` | every word on the site, one catalogue per language, held equal key for key |
| the API client | `packages/web/src/api/client.ts` | the shell's one road to viafrei-api: only the operations of the pinned contract (`api/openapi.json`), each with a deadline; the site key stays inside it |
| the API cache | `packages/web/src/api/cache.ts` (its one door), `packages/web/src/api/cache/` (one module per concern) | fresh copies from memory, ETag revalidation, a stale copy when the API is late, a heap budget, and a limiter on the reads in flight; per-visitor reads are never stored |
| the blocks | `packages/web/src/blocks/`, `packages/web/src/lib/` | render each card or tile from the API's answer; a slow or failed read becomes that block's loading or error state, never a broken page |
| the cards' refresh | `packages/web/src/lib/card-refresh.ts`, `card-refresh/` | the route that answers one card again, and the browser's script that asks for it: small modules the build joins into one script |
| the security headers | `packages/web/src/middleware.ts`, `packages/web/src/security/` | a Content-Security-Policy with a fresh nonce on every response |
| the ETag of a page | `packages/web/src/lib/page-etag.ts` | a verified crawler that has a page without live data gets a 304; a page of live data changes every minute and has none |
| "is the server busy" | `packages/web/src/overload/busy.ts` | the measured waits of this process (its event loop; a page's own read and a card for an API permit) decide, for everybody the same, whether a page that reads the database is started; else 503 with the measured `Retry-After`, a verified crawler gets its held copy (record: `packages/web/PRIVACY-overload.md`) |
| who asks | `packages/web/src/overload/verified-class.ts` | person, crawler, SEO tool or verified search engine / AI assistant, from the user agent and the edge's proof of the address; no header of nginx is needed |
| the location choice | `packages/web/src/location/` | which place a visitor sees first: a remembered choice, the browser's position rounded on the device, or an approximate place looked up from the IP in a local file, never stored; `island/` is what runs of it in the browser: small modules the build joins into one file |
| the design | `packages/design` | the colour tokens, the brand stylesheet, the icons and the building blocks (cards, pills) the pages are made of |
| the static pages | `packages/web/static/` | the one-sentence page the edge serves when the shell cannot answer, and the owner preview |

## A page, from request to response

1. The edge passes the request to the shell.
2. The middleware picks the language (the path, or the `Accept-Language` header on `/`), makes the
   nonce and sets the headers.
3. The route renders the page from the copy deck and the design's building blocks.
4. For each live block, the shell reads viafrei-api (from its cache when the copy is fresh), in the
   page's language. A block whose read misses its short deadline is sent as a placeholder of the
   same size, and an inline script fills it from the shell's own `/fragment/*` route; the rest of
   the page is unaffected.
5. The page is sent, with every inline script carrying the nonce, and each block with its sources'
   attribution.

### When a source is withdrawn

The API stops answering with a source as soon as its register no longer allows it, but the site may still hold what it read
before, in the API cache and in the page copies kept for verified crawlers (`packages/web/src/lib/page-held.ts`). Both are in
the memory of the process alone: restart the site's processes (every replica) after the API has dropped the source, and both
are empty.

## What stays outside

- **The data.** The shell holds no database connection; `scripts/check_web_boundary.sh` refuses one,
  and `scripts/check_backends.ts` refuses any backend but viafrei-api (and the public MCP endpoint
  for the example questions).
- **The edge** (TLS, routing, rate limits, caching). Its contract with this repository is the route
  map `scripts/site-pages.txt`, generated from the page map.

## What checks the decisions

`packages/web/scripts/mutation/` plants one small bug at a time in the modules that decide what is shown, and a test
must fail for each; it is no part of the image. `mutants.ts` makes the bugs from the syntax tree, `written.ts` and
`refused.ts` leave out those that decide nothing (how a thing is written, what the type checker refuses), `scope.ts`
names the modules held, `nearness.ts` finds the tests nearest to each, `verdicts.ts` chooses which test is asked about
which bug, `judges.ts` and `judge.ts` run the tests in processes of their own, where `session.ts` says whose turn it is
and what may be believed, and `equivalent.json` lists the bugs no test could notice, each with its reason.
`.github/workflows/mutation-nightly.yml` runs it, once a night: [CONTRIBUTING](../CONTRIBUTING.md) says when, and what to do about one that
lives.

## The image

`Dockerfile` builds one image: the shell's server bundle, the static pages, the route map and the
GeoIP builder (`scripts/geoip-build.mjs`). It runs as a non-root user on a read-only root and carries
no package manager. The [README](../README.md#the-image) lists what it ships and
[its configuration](../README.md#configuration); [RELEASING](RELEASING.md) explains how it is built,
signed and released.
