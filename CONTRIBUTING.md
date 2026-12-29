# Contributing

This repository holds two things:

- the viafrei.de site shell (`packages/web`);
- the copy of the design tokens and building blocks the shell is made of (`packages/design`).

Changes reach `main` through a pull request with green checks. `main` is squash-merged and linear.

A pull request from a fork cannot read the repository's secrets, `GHCR_READ_TOKEN` among them, so
its `Stack` job fails (it says `GHCR_READ_TOKEN must be set`): it checks every pin of `images.pin`,
and the `carry` pin is a private image. That is not a fault in the change: a
maintainer re-runs it by pushing the same commits to a branch of this repository and opening the
pull request from there.

## Running it

You need Node 26 (CI and the image run 26.13.1), and Docker for the image and the stack.

The privacy tests read the schema of the database release pinned as `database` in `images.pin`, so
`npm run pinned` exports its migrations into `.pinned/database/` first (the image is public). What the
tests hold the site to from the retired app is recorded in `packages/web/test/fixtures/` and read
from there.

The words of the privacy notice and of the terms of use are pinned section by section, in every language
and setting (`packages/web/test/legal-pins.test.ts`). After a change that was ruled on, renew the pins with
`VF_LEGAL_WRITE=1 npx vitest run packages/web/test/legal-pins.test.ts` and commit them with it.

```bash
npm ci
npm run pinned
npm run typecheck && npm run lint && npm test
git ls-files | node scripts/check-docs.mjs   # every link, file and script the documents name exists
npm run gates && bash scripts/check_static_pages.sh && bash scripts/web-i18n-mutation.sh
bash scripts/check_lastmod_commits.sh && bash scripts/changes.test.sh
bash scripts/pins.sh lint && bash scripts/pins.test.sh
docker build -t viafrei-web:local . && IMAGE=viafrei-web:local bash scripts/image-smoke.sh
bash scripts/stack-smoke.sh && bash scripts/stack.sh down
```

The browser suite, the visual comparison and Lighthouse run on Linux only, in the Playwright
container. On a laptop, never install a browser. On macOS the visual test prints `DID NOT RUN` and
proves nothing either way. To compare against the baselines, or re-record them after an intended
change, run it in the container (amd64, the image CI uses):

```bash
bash scripts/visual-container.sh            # compare
bash scripts/visual-container.sh --update   # re-record packages/web/e2e/__screenshots__/linux/
```

In CI the browser suite, the visual comparison, Lighthouse, latency and the page-weight budget run
once per release, in `pre-release.yml` before the tag is made, and on no pull request
or push, so a page change is checked here, in the container, before the push (see
[RELEASING](docs/RELEASING.md#visual-baselines)). `gh workflow run pre-release.yml --ref <branch>`
runs them on a branch.

## Rules the gates hold

- **The documents name what exists** (`scripts/check-docs.mjs`): links, headings, files, npm scripts, and public
  projects alone. It runs in CI's first job, so also for a change of prose.
- **The shell reads no database** (`scripts/check_web_boundary.sh`). Live content comes from
  viafrei-api, read on the server (`packages/web/src/api/client.ts`).
- **No test reaches the network** (`test/offline-guard.ts`, the unit suite's setup file). Loopback
  and the `.test` TLD only. A blocked connection names its host and port.
- **The site reaches viafrei-api and nothing else** (`scripts/check_backends.ts`, viafrei-web#51).
  The code and the configuration name no backend but the API, and the MCP endpoint only for the
  example questions, wherever the site shows them. Browser scripts behind consent and map
  assets are listed as `browser`; that class is trusted by review, not enforced.
  The one reviewed list is `scripts/backends.allow`; a backend the site still reaches today is
  `pending`, with the issue that removes it, and an entry nothing uses fails as stale.
- **Every job has a `timeout-minutes`**: at most 15 in `release.yml`, `pre-release.yml` and
  `mutation.yml`, at most 30 elsewhere
  (`test/workflows.test.ts`); a longer job is split into parallel jobs.
- **The lastmod map changes only at a release** (`scripts/check_lastmod_commits.sh`; see
  [RELEASING](docs/RELEASING.md#the-lastmod-map-at-the-cut)).
- **Every colour pair is declared and passes the contrast check** in both themes: 4.5:1, and 7:1
  for body text (`scripts/web-contrast.mjs` over `packages/design/tokens.css`).
- **Every catalogue has every key in every language** (`packages/web/test/i18n-parity.test.ts`).
  `scripts/web-i18n-mutation.sh` proves that check can fail: five mutants per catalogue, each
  on a copy. `pre-release.yml` runs them all before every release; `--list` prints them.
- **Every mutant of a deciding module is killed** (`packages/web/scripts/mutation/`). The check plants one small bug
  at a time (a condition, a boundary, a fallback, a sort left out, a call dropped), and a test must fail.
  - `npm run mutation -- src/api/cache/rule.ts` judges one module. `scope.ts` there lists the ones held: `mutation.yml`
    judges the changed ones on a pull request and all of them every night. A pull request that changes the check itself
    (its rules, `equivalent.json`) has all of them judged too. One that changes only tests has none: a test that no
    longer notices a mutant is found the night after the merge.
  - Left out, and counted on every run, is what decides nothing: how a decided thing is written (a class, a comma), what
    the type checker would refuse, and what another mutant tells already. `written.ts` and `refused.ts` hold the rule.
  - `npm run mutation -- src/shared/credit-lines.ts --quick` is a first look at a part that is not held yet. It leaves out
    the slowest tests and the loadings, so a whole run kills some of those it names.
  - A mutant that lives is named with its file, line and change. It wants a test of the behaviour. Where no test could
    tell it from the source, it goes into `equivalent.json` with the reason, and with `times` when the same line stands
    in the file more than once.
- **`scripts/site-pages.txt` is generated** from `packages/web/src/site/pages.ts` by
  `packages/web/scripts/site-map.ts`. If the file drifts from the page map, `site-map.test.ts`
  fails.
- **The static pages** in `packages/web/static/` follow `scripts/check_static_pages.sh`:
  - one sentence;
  - both legal links;
  - no script and no external asset;
  - at most 4096 bytes.
- **Every skipped test carries its reason** (`cross-repo(<repo>)` or `pin-skew`), and has a row in
  `docs/moved-from-viafrei.md`. `test/moved.test.ts` checks both.
- **Every action is pinned by commit SHA, and every third-party image by digest**
  (`test/workflows.test.ts`).

## Pull requests

- **One topic per pull request**, with a Conventional Commit title (`feat:`, `fix:`, `docs:`,
  `deps:`, `ci:`…).
  - The squashed title becomes the commit on `main`.
  - release-please reads those commits to choose the next version (see
    [RELEASING](docs/RELEASING.md#version-rules)).
- **Do not edit by hand** a released section of `CHANGELOG.md` or the version in `package.json`.
  The release pull request writes both.
- **Say so in the body, with the route diff,** when a change alters what a visitor or the edge sees:
  a route, a status code, the static pages, an image path or an environment variable.
- **Re-record the visual baselines** in the same pull request when a page changes. Do it in the
  Playwright container.
- **Never put a real credential, host, address or production figure** in a commit, a comment or a
  test fixture. The secret scan reads the whole history.

## Releases

See [docs/RELEASING.md](docs/RELEASING.md).
