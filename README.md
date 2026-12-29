# viafrei-web

The ViaFrei user interface: the public website [viafrei.de](https://viafrei.de) and the building
blocks its pages are made of.

ViaFrei collects German open transport data (motorway traffic and roadworks, fuel prices, EV
charging, parking, departures, weather warnings) and answers questions about it, on this site and
through AI assistants (the MCP endpoint `https://mcp.viafrei.de/mcp`). This repository is the website:
every page, in every language, rendered on the server from the answers of
[viafrei-api](https://github.com/mavrovde/viafrei-api) ([api.viafrei.de](https://api.viafrei.de)).
The site reads no database and no other data service.

## Quick start

[docs/development.md](docs/development.md) explains the set-up; [CONTRIBUTING.md](CONTRIBUTING.md)
lists every check.

1. Run `npm ci && npm run pinned`.
2. Run `npm run typecheck`, `npm run lint` and `npm test`.
3. Run `bash scripts/stack-smoke.sh` to try the shell against the pinned releases
   (`bash scripts/stack.sh down` removes the stack).

## Documentation

- [docs/architecture.md](docs/architecture.md): how the site is built and how a page is put together.
- [docs/pages.md](docs/pages.md): which pages there are, their addresses and the rules they keep.
- [docs/development.md](docs/development.md): running it, testing it and changing it.
- [docs/settings.md](docs/settings.md): every operational setting (limits, timeouts, caps), its default and its check.
- [CONTRIBUTING.md](CONTRIBUTING.md): the command list and the rules the checks hold.
- [docs/RELEASING.md](docs/RELEASING.md): how a release and its image are made.
- [SECURITY.md](SECURITY.md): how to report a problem, and what CI may show.

## The ViaFrei projects

ViaFrei is a group of repositories, each with its own area. The public ones:

| project | area |
|---|---|
| **viafrei-web** (this one) | the website: its pages, its design system and the checks of both |
| [viafrei-api](https://github.com/mavrovde/viafrei-api) | the HTTP API every client reads: this site and the MCP server |
| [viafrei-mcp](https://github.com/mavrovde/viafrei-mcp) | the MCP server for AI assistants; it reads viafrei-api |
| [viafrei-translator](https://github.com/mavrovde/viafrei-translator) | the translation of German messages; viafrei-api asks it, this site never does |
| [viafrei-database](https://github.com/mavrovde/viafrei-database) | the schema, shipped as a signed image with its TypeScript migrator |
| [viafrei-status](https://github.com/mavrovde/viafrei-status) | the page of status.viafrei.de |

Data collection and operations (hosting, the edge, deploys, backups) live in private repositories.
A change that crosses an area is an issue in the project that owns it.

## What this project owns

- **The site shell** (`packages/web`): pages rendered on the server with Astro.
  - every page of the page map, in every language (`LIVE_LANGS` in `packages/web/src/site/pages.ts` lists them): place pages, the News page, sitemaps,
    robots.txt and the AI-reader files (`llms.txt`, `llms-full.txt`);
  - the server-side viafrei-api client and its cache (`packages/web/src/api/`);
  - consent and analytics, the CSP middleware and the location choice.
- **The design tokens and building blocks the site uses** (`packages/design`). It is not published
  as a package.
- **The static pages the edge serves when the shell cannot answer:** the fallback page and the owner
  preview. They live in `packages/web/static/`, and in the image at
  `/srv/site-static/{fallback,preview}/index.html`.
- **The route map `scripts/site-pages.txt`**, generated from the page map. It is shipped in the
  image at `/srv/site-static/site-pages.txt`, and as an asset of every release.
- **The GeoIP builder `scripts/geoip-build.mjs`**, shipped in the image at
  `/app/scripts/geoip-build.mjs`.
- **The UI gates:**
  - copy-deck parity, contrast and the boundary;
  - the static pages and the visual baselines;
  - the browser suite, Lighthouse, latency and the page-weight budget (once per release, before
    the image is published).

## What it does not own

- **The data.** The shell holds no database connection (`scripts/check_web_boundary.sh`) and
  reaches no backend but viafrei-api (`scripts/check_backends.ts`); the example questions on the
  site are asked of the public MCP endpoint (`WEB_MCP_URL`).
- **The edge** (TLS, routing, rate limits, caching). The route map is the contract with it.
- **The MCP server and its tools.** These are viafrei-mcp's.

## Configuration

The image reads its configuration from the environment. The main variables:

| variable | default | what it is |
|---|---|---|
| `VIAFREI_API_URL` | `http://127.0.0.1:8080` | viafrei-api's origin (no path); the site's only data source |
| `VIAFREI_API_KEY` | unset (keyless reads) | the site's API key, sent as a Bearer header and never logged; 16 to 512 visible ASCII characters |
| `WEB_FRAGMENT_KEY` | unset (the server does not start) | the key the pages sign their card queries with: 64 hex characters (32 random bytes, `openssl rand -hex 32`), the same in every replica, never logged. Required |
| `WEB_FRAGMENT_PREVIOUS_KEY` | unset | the key before a rotation, still accepted; remove it once `WEB_FRAGMENT_TOKEN_LIFETIME_S` has passed |
| `HOST`, `PORT` | `0.0.0.0`, `8792` in the image | the listener |
| `IMPRESSUM_NAME`, `IMPRESSUM_STREET`, `IMPRESSUM_CITY`, `IMPRESSUM_EMAIL` | unset | the § 5 DDG identity; without it `/impressum` and `/datenschutz` answer 500. Optional: `IMPRESSUM_PHONE`, `IMPRESSUM_VAT_ID`, `IMPRESSUM_AUTHORITY`, `CONTACT_EMAIL` |
| `GOOGLE_TAG`, `CLARITY_PROJECT_ID`, `CLARITY_ENABLED` | unset (no analytics) | analytics, started only after consent |
| `INDEXNOW_KEY` | unset (`/<key>.txt` is a 404) | the IndexNow key file |
| `GEOIP_FILE` | unset (the IP step is skipped) | absolute path of the VFGEO1 file `geoip-build.mjs` writes |
| `VF_STAGING` | off | `1` marks a staging site: `noindex`, a disallow-all robots.txt and no analytics |
| `APP_VERSION` | unset (no version shown) | the version the developers page and the structured data show |
| `APP_BUILT_AT` | unset | the build time the sitemaps' page dates start from |

Every limit, timeout and cap (`WEB_*`, `VIAFREI_API_MAX_IN_FLIGHT`) is a setting with a default and
a checked range: see [docs/settings.md](docs/settings.md). A value out of range stops the start
with a message naming the variable.

## The image

The image is `ghcr.io/mavrovde/viafrei-web:X.Y.Z`.

- It is built for linux/amd64 only (older releases also carry linux/arm64); on an ARM machine pull and run it with
  `--platform linux/amd64`.
- It is signed with cosign (keyless), with SLSA provenance and an SPDX SBOM.
- It is released only from a confirmed `vX.Y.Z` tag. There are no edge or sha tags (see
  [docs/RELEASING.md](docs/RELEASING.md)).

| | |
|---|---|
| port | 8792 (`PORT`); the health check is `/healthz` |
| user | uid 10001; it runs with a read-only root, and has no npm |
| ships | `/app/packages/web/dist`, `/app/scripts/geoip-build.mjs`, `/srv/site-static/{fallback,preview}/index.html`, `/srv/site-static/site-pages.txt`, `/licenses/{LICENSE,NOTICE,third_party}` |

To build the GeoIP file with the image, with no network:

```bash
gunzip -c dbip-city-lite-YYYY-MM.csv.gz | docker run --rm -i --network none -v "$PWD/out:/out" \
  ghcr.io/mavrovde/viafrei-web:X.Y.Z node /app/scripts/geoip-build.mjs --release YYYY-MM --out /out/geoip.vfgeo
```

## What it depends on

Released images only, each pinned by version and digest in [`images.pin`](images.pin):

| key | used for |
|---|---|
| `api` | the viafrei-api release the local stack runs. The site's client may be generated from a newer one, which `packages/web/src/generated/api-operations.ts` names |
| `database` | the viafrei-database release that migrates the local stack's throwaway database, and whose schema the privacy tests read (`npm run pinned`) |
| `carry` | the earlier image whose hashed site asset files a release build keeps serving for 14 days |

## Data and attribution

Every live figure on the site comes from viafrei-api, and each answer carries its sources'
attribution, which the site prints with the card it belongs to. The data terms of each source are
binding: a change must keep every credit line visible wherever its data is shown. The site's own
additions carry their own credits: map data © OpenStreetMap contributors (ODbL 1.0), and, where the
approximate location from the IP address is used, "IP Geolocation by DB-IP" (CC BY 4.0).

## Licence

The code in this repository is licensed under the [Apache License 2.0](LICENSE); that covers the code only, not the data the site shows, nor the ViaFrei name and logo, and [NOTICE](NOTICE) lists the material of other publishers in it.
