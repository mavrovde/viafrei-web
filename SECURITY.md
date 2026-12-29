# Security policy

## Reporting a vulnerability

Please do not report security issues in public issues, pull requests or
discussions. Use GitHub's
[private vulnerability reporting](https://github.com/mavrovde/viafrei-web/security/advisories/new).

- **Acknowledgement** within 3 working days.
- **Coordinated disclosure:** we publish an advisory once a fix is released,
  and at the latest 90 days after your report unless we agree another date
  with you.
- **Remediation targets** from confirmation: critical 2 days, high 7 days,
  medium 30 days, low with the next minor release.

Please describe a leaked credential or token by where you found it, not by
quoting it: a quoted secret in a report is one more copy of it.

## Supported versions

Until 1.0.0 only the newest release receives fixes.

## What is in scope

- the site shell as it runs: every route of `scripts/site-pages.txt`, its
  CSP and headers, the consent and analytics code, the location choice (the
  browser position is rounded on the device; an IP lookup is never stored);
- the container image as published, including `/srv/site-static/*` and
  `/app/scripts/geoip-build.mjs`;
- the boundary: the shell reads no database (`scripts/check_web_boundary.sh`).

The data the site shows comes from viafrei-api, and the example questions from
viafrei-mcp: report a problem there through
[viafrei-api's](https://github.com/mavrovde/viafrei-api/security/advisories/new) or
[viafrei-mcp's](https://github.com/mavrovde/viafrei-mcp/security/advisories/new)
private reporting. A problem with the edge in front of viafrei.de (TLS, routing)
can be reported here; we pass it on.

## Automated checks

To save CI minutes, only Mutation has a schedule (once a night), a pull request
that changes prose only (`*.md`, `docs/`) skips every job but the one that decides so, and on
`main` only the merge commit of a release pull request runs the full set (the release gate reads
its jobs); its unit shards are spared when the pull request passed on the same tree. The browser
and DAST checks and the mutants of the catalogues run once per release, on the release branch, and count for the tag of
exactly that tree. Everything is run locally before the one push.

| Check | Workflow | Runs on |
|---|---|---|
| type checking, linting, shell syntax, actionlint | CI (Lint) | every pull request, a release's merge commit |
| unit tests, with coverage | CI | every pull request, a release's merge commit |
| contrast, boundary, static pages, the pins | CI (Site gates) | every pull request, a release's merge commit |
| the mutants of the modules that decide what is shown | Mutation | every pull request, for the modules it changes; every night, all of them |
| the i18n mutation proof, every catalogue | Pre-release (Catalogue parity mutants) | every release, before the tag is made; a dispatch on a branch |
| the browser suite, page weight, Lighthouse, latency, visual | Pre-release | every release, before the tag is made; a dispatch on a branch |
| OWASP ZAP (DAST) | Pre-release | every release, before the tag is made; a dispatch on a branch |
| Trivy over the image, the image smoke | CI (Image) | every pull request, a release's merge commit |
| the shell against the pinned releases | CI (Stack) | every pull request, a release's merge commit |
| SonarCloud | CI | every pull request, a release's merge commit |
| CodeQL (SAST), gitleaks | Security | every pull request, a release's merge commit |
| dependency licences | Security | every pull request, a release's merge commit |
| dependency review | Security | pull requests only |

A new advisory against an unchanged tree is found by Dependabot's alerts, and one against a package of the
image by the next Trivy scan.

**What CodeQL reads.** Every source file except the test suites: `packages/*/test/` and
`packages/web/e2e/` are left out (`.github/codeql/codeql-config.yml`), because no test file reaches
the image — it ships the built `packages/web/dist` alone — and the security queries there flag
assertion code, not a reachable path. `packages/*/src` (the design package's test helpers in
`src/testing/` included), `packages/web/scripts/`, `scripts/` and the root `test/` are analysed.

**What gitleaks allows.** `.gitleaks.toml` keeps every default rule and makes one exception: the
`generic-api-key` rule, in three named test files, for a literal that is the hexadecimal digits in
order — the test IndexNow and staging keys, which are no service's keys. On a pull request the base
revision's copy judges, so a pull request cannot widen it, and a `.gitleaksignore` is refused.

Dependabot proposes updates monthly, after a seven-day cooldown, for npm, the actions
(each pinned by commit SHA), the Dockerfile's base image and the compose
file. A TypeScript release at or above typescript-eslint's supported upper
bound (today 6.1.0) is not proposed; `test/workflows.test.ts` keeps the bound
equal to that range.

### What a public CI log can carry

Anyone can read the logs and the artifacts of this repository's workflows. No test reads private code:
what the site is held to from the retired main application is recorded in
`packages/web/test/fixtures/`, with its SQL and internal notes as hashes only
([docs/moved-from-viafrei.md](docs/moved-from-viafrei.md#what-the-retired-app-still-answers)). The
uploaded artifacts (coverage, visual baselines, the ZAP report) are kept one to seven days.

### Images bumped by hand

Pinned by digest inside a `run:` line, a script, a workflow input or the compose
file where Dependabot does not look (`test/workflows.test.ts` refuses one without a
digest). Every image comes from `mirror.gcr.io` (Docker Hub's anonymous cache: the
same digest, without the Docker Hub login the runners' pulls were refused for on
2026-12-16), `ghcr.io` or `mcr.microsoft.com`, never from Docker Hub itself;
`test/workflows.test.ts` refuses an image of any other registry in a workflow,
script, compose file or Dockerfile:

| Image | Used by | Where it is pinned |
|---|---|---|
| `mirror.gcr.io/library/node` | every stage of the image | `Dockerfile` |
| `mirror.gcr.io/zaproxy/zap-stable` | the DAST scan | `scripts/zap-scan.sh` |
| `mirror.gcr.io/postgis/postgis` | the stack's throwaway database | `docker-compose.yml` |
| `mirror.gcr.io/moby/buildkit` | every `setup-buildx-action` | `.github/workflows/*.yml` (`driver-opts`) |

### Tools bumped by hand

Installed from their GitHub release by `scripts/ci-tool.sh`, pinned by version and
the asset's sha256 (a download that does not match is refused), not pulled from
Docker Hub, which refused the runners' anonymous pulls on 2026-12-16
(`test/workflows.test.ts` holds each pin's shape):

| Tool | Used by | Where it is pinned |
|---|---|---|
| actionlint | the Lint job | `scripts/ci-tool.sh` |
| trivy | the image scan | `scripts/ci-tool.sh` |
| gitleaks | the history scan | `scripts/ci-tool.sh` |

The ViaFrei images the stack runs (viafrei-api, viafrei-database) are pinned in `images.pin`
([RELEASING](docs/RELEASING.md#the-pins-imagespin)).

Release images are signed with cosign (keyless) and carry a build-provenance
attestation and an SPDX SBOM; [RELEASING](docs/RELEASING.md) shows how to
verify them. An image that does not verify against that identity, or whose
signing commit is not on `main`, is not ours.

## Release tags

The release workflow always runs on a tag, as it is in the tagged commit, and
its certificate names `release.yml@refs/tags/vX.Y.Z`. The tag rulesets
([RELEASING](docs/RELEASING.md#tag-rulesets-applied-once-by-a-repository-admin-no-workflow-applies-them))
keep a `v*` tag from being moved or deleted, and the gate refuses a tag whose
commit is not on `main` or is not the commit the run was started for.
It also refuses a commit whose exact tree has no green pre-release run (`scripts/pre-release-passed.sh`).
Before an image is built, `scripts/ghcr-not-released.sh` asks the registry
whether `:X.Y.Z` already exists, and asks again before tagging.
