# viafrei-web: the viafrei.de site shell (Astro SSR, node standalone adapter) and the files the edge
# serves without it, in one small image (viafrei-web#2).
#
#   docker run -p 8792:8792 -e VIAFREI_API_URL=http://api:8080 IMAGE
#
#   /app/packages/web/dist/server/entry.mjs     the shell, port 8792; the bundle is self-contained
#                                               (vite.ssr.noExternal), so no node_modules ship
#   /srv/site-static/fallback/index.html        the nginx error_page fallback (#405)
#   /srv/site-static/preview/index.html         the owner preview's page
#   /srv/site-static/site-pages.txt             the public route map (packages/web/scripts/site-map.ts)
#   /app/scripts/geoip-build.mjs                the VFGEO1 builder; the deployment's monthly job runs it,
#                                               writing to a mounted directory (the root is read-only):
#                                               gunzip -c dbip-city-lite-YYYY-MM.csv.gz | docker run --rm -i \
#                                                 --network none -v DIR:/out IMAGE node /app/scripts/geoip-build.mjs \
#                                                 --release YYYY-MM --out /out/geoip.vfgeo
#
# With `publish-assets` after the entry the same image puts its browser files into the folder the instances share
# (WEB_SHARED_ASSETS_DIR), and ends: the step a deployment runs before the site, with the volume writable for it alone.
# /srv/web-assets is the empty place for that volume, owned by the image's user (docs/RELEASING.md).
#
# The shell's path and command are the ones viafrei-app's image used (/app, the same entry), so a
# Deployment moves from that image to this one by its image line. The base is the Node viafrei-app
# 2.6.17/2.6.18 runs, named literally and pinned by digest in both stages so Dependabot proposes
# the update. Runs as uid 10001 on a read-only root file system: it writes nothing.

# --- the earlier releases' /_a/ files (viafrei-web#36) ---------------------------------------------
# Every build names the site's browser files by content hash. A deploy used to drop the previous
# build's names, and search renderers replaying stored HTML got 404s for them (210 Googlebot requests
# a day). So the build stage copies earlier images' packages/web/dist into the new one's _a/ for 14
# days (packages/web/scripts/carry-assets.ts).
#
# This stage is the DEFAULT and holds one file, NO-PREVIOUS-RELEASE: compose and CI builds carry
# nothing, and their image's carried-assets.json says so ("previous": null). A release build replaces
# the stage with a local directory holding each earlier image's dist under its digest's hex, at the same
# app/packages/web/dist path as this stage (scripts/carry-previous.sh, run by release.yml), passing
#   --build-context web-assets-previous=<that directory>
#   --build-arg WEB_ASSETS_PREVIOUS="<image>@sha256:… …"
# (a named build context replaces the stage of the same name). carry-assets.ts fails the build when the
# two disagree, so a named image that did not arrive is never a silent "nothing to carry".
FROM --platform=$BUILDPLATFORM mirror.gcr.io/library/node:26.13.1-alpine3.24@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS web-assets-previous
RUN mkdir -p /app/packages/web/dist && touch /app/packages/web/dist/NO-PREVIOUS-RELEASE

# The build stage runs on the BUILD platform, never under emulation: it ships only dist/ (JavaScript
# and assets, the same bytes on every architecture; npm ci runs with --ignore-scripts, so no native
# module is built). The image is published for linux/amd64 alone; a laptop of another platform builds it
# natively up to the runtime stage.
FROM --platform=$BUILDPLATFORM mirror.gcr.io/library/node:26.13.1-alpine3.24@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS build
WORKDIR /src
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 ASTRO_TELEMETRY_DISABLED=1
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/web/package.json packages/web/
COPY packages/design/package.json packages/design/
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY packages/design packages/design
COPY packages/web packages/web
COPY scripts/site-pages.txt scripts/geoip-build.mjs scripts/
RUN npm run build -w @viafrei/web \
 && test -f packages/web/dist/server/entry.mjs \
 && mv packages/web/dist/third-party /src/third-party
# The carry (viafrei-web#36, the stage above): after the site's own build, so a changed
# WEB_ASSETS_PREVIOUS re-runs only these steps. Plain node runs the .ts file (type stripping).
ARG WEB_ASSETS_PREVIOUS=""
COPY --from=web-assets-previous /app/packages/web/dist /tmp/web-assets-previous
RUN node packages/web/scripts/carry-assets.ts /tmp/web-assets-previous packages/web/dist "$WEB_ASSETS_PREVIOUS" \
 && rm -rf /tmp/web-assets-previous

FROM mirror.gcr.io/library/node:26.13.1-alpine3.24@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5
# tini forwards SIGTERM and reaps. npm and npx are removed: the shell never runs them, and npm's own
# bundled dependencies are what an image scan reports (viafrei-database's measurement).
# The packages are held at a FLOOR (>=), never an exact release: Alpine's index keeps only the newest release
# of each package, so an exact -rN pin breaks the build as soon as the package moves. The floor is the first release with the fix;
# apk installs the newest release at or above it, and the published image is pinned by its digest.
# libssl3/libcrypto3 >= 3.5.10-r0: the base image ships 3.5.9-r0, which carries CVE-2026-124709 (HIGH, fixed since 3.5.9-r2).
# busybox/busybox-binsh/ssl_client >= 1.37.0-r32: the base image ships 1.37.0-r31, which carries CVE-2026-140044 (HIGH, fixed in r32).
# tini >= 0.19.0-r3: the release the image was first built with.
# Drop these floors once the node base image itself carries the fixes.
RUN apk add --no-cache "busybox-binsh>=1.37.0-r32" "busybox>=1.37.0-r32" "libcrypto3>=3.5.10-r0" \
    "libssl3>=3.5.10-r0" "ssl_client>=1.37.0-r32" "tini>=0.19.0-r3" \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
 && addgroup -g 10001 -S viafrei && adduser -u 10001 -S -G viafrei -H -h /tmp viafrei \
 && install -d -o 10001 -g 10001 /srv/web-assets
WORKDIR /app
COPY --from=build /src/packages/web/dist ./packages/web/dist
COPY --from=build /src/packages/web/package.json ./packages/web/package.json
COPY --from=build /src/scripts/geoip-build.mjs ./scripts/geoip-build.mjs
COPY packages/web/static/fallback/index.html /srv/site-static/fallback/index.html
COPY packages/web/static/preview/index.html /srv/site-static/preview/index.html
COPY scripts/site-pages.txt /srv/site-static/site-pages.txt
# The licence of this code, the notices of the material in it, and the licence texts of the npm packages both bundles
# contain (packages/web/scripts/third-party.mjs; a bundled package without one fails the build). The build stage moved
# them out of dist/, so the image holds them once.
COPY LICENSE NOTICE /licenses/
COPY --from=build /src/third-party /licenses/third_party/
ARG VERSION=dev
ARG GIT_SHA=unknown
LABEL org.opencontainers.image.title="viafrei-web" \
      org.opencontainers.image.description="The viafrei.de site shell, its edge fallback and preview pages, the route map and the GeoIP builder" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.source="https://github.com/mavrovde/viafrei-web" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${GIT_SHA}"
# APP_VERSION is NOT set here: the developers page and the structured data show the version the HOST
# reports (the MCP server's release), and the deployment sets it, as it did for viafrei-app.
ENV NODE_ENV=production HOME=/tmp HOST=0.0.0.0 PORT=8792 ASTRO_TELEMETRY_DISABLED=1
USER 10001:10001
EXPOSE 8792
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8792/healthz"]
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "--conditions=viafrei-dist", "packages/web/dist/server/entry.mjs"]
