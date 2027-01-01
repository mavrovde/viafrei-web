# Releasing

This repository publishes one thing: the image `ghcr.io/mavrovde/viafrei-web`, the viafrei.de
site shell. It is released the way viafrei-database is (its `release.yml`, `release-please.yml`,
`scripts/ci-gate.ts`, `scripts/ghcr-not-released.sh` and `scripts/approve-release-runs.sh` were
copied, and only the image, the identity and the checks of the image differ). Nothing is published
to npm: `@viafrei/web` and `@viafrei/design` are private workspaces.

## How a release happens

```text
a Conventional Commit lands on main
  -> release-please keeps a release pull request open: package.json's version, CHANGELOG.md, and the
     lastmod map, made and committed by release-please.yml each time (below)
the release pull request is finished
  -> gh workflow run pre-release.yml --ref <its branch>: the browser tests and the pictures of the pages
     that changed since the last release (under 5 minutes)
merge of the release pull request into main, once that run is green and no night has an open fault (docs/nights.md)
  -> CI and Security succeed on that commit (the newest run of each, a push to main), and every
     required job of each ran and passed: a run of skipped jobs concludes success too, so the run
     alone is not evidence (scripts/ci-gate.sh reads its jobs)
  -> the pre-release run passed on exactly this commit's tree (scripts/pre-release-passed.sh)
  -> no night found a fault that is still open; a missing, old or cut night is only a notice
     (scripts/night.sh clear)
  -> a draft GitHub release, then the annotated tag vX.Y.Z on that commit
     (all of it checked first; an existing tag is refused, never moved)
  -> release.yml, started on that tag:
     gate (the same checks again) -> build linux/amd64 -> checks of the image -> push by digest
     -> cosign sign (keyless) -> SLSA build provenance -> SPDX SBOM
     -> verify (pull, cosign verify, both attestations against the tag's commit, boot, /healthz)
     -> only then :X.Y.Z, :X.Y (newest patch of its minor) and :latest (newest tag)
  -> the release page: site-pages.txt uploaded as an asset and read back, then published with
     the digest and the commands to verify it
```

There is no `edge` image, no image for a branch, a commit or a pull request, and no `sha-…` tag.
A tag whose commit is not on `main`, whose version is not `package.json`'s, that has a suffix
(`-rc.1`) or that is lightweight publishes nothing.

### A tree is tested once

The merge of an up-to-date branch has exactly the branch's tree, so what passed there is not run again:

- **The pre-release run** (`pre-release.yml`) counts for the tag of exactly its tree. The lookup reads the tree of
  the release commit and the newest dispatched run on that tree: it must have concluded success, with every job of it
  a success. No run, a red, cancelled or unfinished one, or one on a tree that differs in a single byte refuses the
  release, first before the tag is made, then again before anything is built. A commit on the release branch after the
  run (a new lastmod map, a rewritten changelog) needs a new run.
- **The unit shards** are spared on the release's merge when the pull request's CI run passed on the same tree
  (`scripts/same-tree.sh`, the job `Tree tested already`). Every required job still runs, and what cannot be told
  runs the shards.

### The pages before a release

`scripts/changed-pages.ts` compares the branch with the last release and asks what each changed file reaches: which pages
import a component, a block, a script or a style, however deep, and which say a text of the catalogue. It prints the pages
it chose, and why, in the run's summary.

- **A page whose own code changed** (its page file, its folder under `src/features`, what no other page is made of, a text
  one of these says) always has every browser test of its kind, all its pictures and its audit of accessibility, however
  much else changed; so have the pages of a file that few kinds share. What each browser file tests and whose each folder
  is stands in `packages/web/e2e/pages-tested.json`; a new one is entered there.
- **Every page** (the layout, a global style, the middleware and what it is made of, a shared module, a dependency,
  what the browser tests are made of): the small set, which is one
  page of every kind in German, on a phone and on a desktop, light and dark, with tests all pages share, the check of
  every language's words and the check of every page's addresses and sources (`site`), beside the pages above. The shared tests it leaves out stand under `night` in the same table.
- **Never nothing.** No page touched, or a change that cannot be judged, is the small set too, the latter with a warning.
- **No chosen test is left out for its time:** more tests take more machines, sixteen at the most.

The audit of accessibility opens only pages the site map lists (`src/site/pages.ts`): a single place, station, motorway,
road, state, charging or fuel page is judged by its own browser tests and pictures, and not by the audit, here or at night.

Everything, on every page, runs [once a night](nights.md). `node scripts/changed-pages.ts` shows the choice on a laptop.

The images are built for `linux/amd64` alone. Older releases also carry `linux/arm64`; what is published stays.

### The checks of the image (release.yml, before the push)

- the OCI `version` label equals the tag, the `revision` label the tag's commit;
- `/srv/site-static/site-pages.txt` inside the image is byte-equal to `scripts/site-pages.txt`
  of the tagged commit (the route map the edge's probes read);
- after the push, the verify job pulls the published digest and smokes it: hardening, the static
  pages, the route map, the GeoIP builder, `/healthz` and `/de`.

`scripts/image-smoke.sh` (CI `Image`) checks the rest on every pull request: uid 10001, no npm or
npx, the two static pages byte-equal to `packages/web/static/`, `geoip-build.mjs` building a
VFGEO1 file with no network, `/de` with no API reachable, the CSP header and a 404.

### What the release carries

| artefact | where |
|---|---|
| the image | `ghcr.io/mavrovde/viafrei-web:X.Y.Z` (and `:X.Y`, `:latest`), linux/amd64 |
| the signature | cosign keyless, identity `release.yml@refs/tags/vX.Y.Z` of this repository |
| provenance | `actions/attest-build-provenance`, pushed to the registry |
| SBOM | SPDX JSON from `anchore/sbom-action`, attested |
| `site-pages.txt` | release asset, equal to the image's `/srv/site-static/site-pages.txt` |

Verify an image:

```bash
cosign verify ghcr.io/mavrovde/viafrei-web@sha256:<digest> \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  --certificate-identity-regexp '^https://github\.com/mavrovde/viafrei-web/\.github/workflows/release\.yml@refs/tags/v[0-9]+\.[0-9]+\.[0-9]+$'
gh attestation verify oci://ghcr.io/mavrovde/viafrei-web@sha256:<digest> --repo mavrovde/viafrei-web \
  --signer-workflow mavrovde/viafrei-web/.github/workflows/release.yml
```

Then check that the signing commit (`.optional.githubWorkflowSha` of `cosign verify --output json`)
is on `main`: `gh api repos/mavrovde/viafrei-web/compare/main...<sha> --jq .status` must print
`identical` or `behind`.

### Version rules

While the version is `0.x`: `feat:` raises the minor, `fix:` the patch, and `feat!:` or a
`BREAKING CHANGE:` footer the minor. `docs:`, `deps:`, `ci:`, `build:`, `perf:`, `refactor:` and
`revert:` raise the patch; `test:`, `chore:` and `style:` release nothing on their own. A change
that alters what a visitor or the edge sees (a route, a route's status, the static pages, the image's
paths, an environment variable) is said in the release pull request's body.

A release or a repair of the site is never tied to a change of a pipeline: they go separately.

## When a release stops

A version tag is never reused, moved or deleted:

- **Nothing published yet** (no `:X.Y.Z`): `gh workflow run release.yml --ref vX.Y.Z`. The gate
  runs again in full.
- **The image is tagged, the release page is not:** `gh run rerun <run-id> --failed`.
- **The tag job failed before the tag existed:** fix the cause, `gh run rerun <run-id> --failed`.
- **The tag job failed after the tag existed:** look at the runs of `release.yml` first. When one of the tag is there and
  only waits for a machine (`queued`), it starts by itself: a second one would publish, and the first then refuse. With
  none, `gh workflow run release.yml --ref vX.Y.Z`. Then `gh workflow run release-please.yml --ref main` for the next
  release pull request.
- **The tag job or the gate found no green pre-release run on the tree:** nothing was tagged or built. Run
  `gh workflow run pre-release.yml --ref main` while `main` still stands at the release commit (else push a branch at
  that commit and name it), wait until it is green, then `gh run rerun <run-id> --failed`.
- **A night found a fault** (the tag job refuses and names the run, before the tag exists; a night that was only cut
  stops nothing). What was at fault decides:
  - *Only a test or a picture.* Repair it on `main`, repeat the red parts there
    ([What runs at night](nights.md)), and once that is green `gh run rerun <run-id> --failed`, as long as only the test
    was repaired since: then the site of the release commit is the one the night passed.
  - *The site.* Do not run the job again: it would tag the old commit, with the fault in it, behind a green gate. A pull
    request repairs the site and takes the release commit back (`package.json`, `package-lock.json`, `CHANGELOG.md`,
    `.release-please-manifest.json`), and the draft release is deleted by hand: without the tag of the manifest's version
    no release pull request is built. After the merge repeat the red parts. The next proposal is the same version again,
    with the repair in it.
- **A pre-release job failed:** a flaky one: `gh run rerun <run-id> --failed`; the run is judged by its last attempt.
  A real fault is fixed on the release branch or on `main`, before anything is merged or tagged.
- **The fault is in the tagged commit:** fix it on `main` and release a new patch.
  The fix opens the next release pull request only when its type releases (Version rules): a
  `test:` or `chore:` fix alone (re-recorded visual baselines, say) releases nothing, so the patch
  is cut by the next commit of a type that releases (see Version rules), or by a commit whose body
  carries release-please's `Release-As: X.Y.Z` footer. The stopped tag stays as it is, with its
  draft and no image; the new patch is the release.

Rollback is the deployment's: it deploys the previous image digest. This repository never
re-tags an older image as `latest`.

## What runs, and when

Everything is verified locally before the single push, and nothing is pushed to re-run CI.

| workflow | triggers | what runs |
|---|---|---|
| CI | `pull_request` and `push` to `main`; `workflow_dispatch` | first the `Changes` job (`scripts/changes.sh`): when every changed file is prose, every other job is skipped. Otherwise every job, the unit tests in four shards; on `main` only for a release's merge (`chore: release X.Y.Z`), its unit shards spared when the same tree is tested. No browser check: that is Pre-release |
| Security | the same | the same `Changes` job, then CodeQL, the licences, gitleaks; dependency review on a pull request; on `main` only for a release's merge |
| Pre-release | `workflow_dispatch` on a branch; a pull request that changes the workflow itself | the browser tests (up to sixteen machines) and the pictures (two) of the pages that changed since the last release. Nothing published |
| Pages nightly, Mutation nightly | every night; `workflow_dispatch` | everything heavy ([What runs at night](nights.md)). A red night opens one issue; what it found stops every release until it is repaired |
| Pictures | `workflow_dispatch` on a branch | records the pictures of the pages it is given, to be committed |
| Release Please | `workflow_run` of CI and Security on `main`, `workflow_dispatch` | the release pull request, the draft, the tag |
| Release | `push` of a `v*` tag, `workflow_dispatch` on a tag | the gate, the publish, the verification, the tags, the release page |

Lighthouse sometimes returns a run without a performance score (`NO_NAVSTART`: its trace lacks the start of
the navigation). That is a fault of the tool, on changing pages. Of eight release runs read on 2026-12-22, six
had it, 1 to 5 times among at least 35 audits, and one of them failed for it. `packages/web/scripts/lighthouse.ts` repeats an
incomplete audit, twice a page at the most; a third on one page is "could not check",
and the job asks once more from the beginning. The number of audits a page is not lowered.

Only the nights have a `schedule`. CI and Security cancel a pull request's older run
(`cancel-in-progress`). Dependabot opens its pull requests monthly.

The push to `main` stays because the release gate (`scripts/ci-gate.ts`) requires CI and Security
to have concluded success on the release's own merge commit, and Release Please starts from their
completion; on any other merge they run the `Changes` job alone, because the pull request passed on the same tree.

## Branch protection and required checks

`main` is protected: a pull request, squash merge, linear history, no force push, no deletion,
0 approving reviews (the release pull request is opened by the workflow's token), and these checks
required by name:

<!-- required-checks:begin -->
- `Changes in CI (code, or prose only)` (a broken one skips the jobs after it, and a skipped check passes)
- `Changes in Security (code, or prose only)` (the same)
- `Lint`
- `Unit tests` (the fan-in of the four shards)
- `Site gates`
- `Image (build, scan, smoke)`
- `Stack (the shell against the pinned releases)`
- `CodeQL (TypeScript)`
- `Dependency review`
- `Dependency licences`
- `Secrets in history (gitleaks)`
<!-- required-checks:end -->

`test/workflows.test.ts` holds this list to the jobs that exist. The jobs of `pre-release.yml` are not required checks:
no pull request reports them, and a required check that never reports would block every merge. They are required by the
release itself (`scripts/pre-release-passed.sh`).

A pull request that changes prose only (`*.md`, `docs/`, LICENSE, CODEOWNERS, the issue and pull
request templates) runs the `Changes` job and skips every other job; a skipped job satisfies its
required check, so it merges like any other. A prose file a test reads (`TESTED_PROSE` in
`scripts/changes.sh`, held to the tests by `test/workflows.test.ts`) counts as code. When
`changes.sh` cannot read the diff it answers "code", so an error runs the jobs rather than skipping
them. `SonarCloud analysis` runs and reports but is not required: it depends on an outside service whose outage must
not block a merge. When SonarCloud does not answer, the job asks three times more (`scripts/sonar-again.sh`), says "not
reachable" in the run's summary and stays green, for Release Please waits for a green run; any other failure of the analysis
is red.

### Tag rulesets (applied once by a repository admin; no workflow applies them)

```sh
gh api -X POST repos/mavrovde/viafrei-web/rulesets --input - <<'JSON'
{
  "name": "release tags",
  "target": "tag",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/tags/v*"], "exclude": [] } },
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }
  ],
  "rules": [{ "type": "update" }, { "type": "deletion" }, { "type": "non_fast_forward" }]
}
JSON
gh api -X POST repos/mavrovde/viafrei-web/rulesets --input - <<'JSON'
{
  "name": "no suffixed release tags",
  "target": "tag",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/tags/v*-*", "refs/tags/v*+*"], "exclude": [] } },
  "bypass_actors": [],
  "rules": [{ "type": "creation" }]
}
JSON
```

The one bypass is the repository's admin role. GitHub refuses an `Integration` bypass actor (the
Actions app) on a repository owned by a user rather than an organisation (HTTP 422), so none is
listed: the release workflow creates a tag, which the first ruleset does not restrict, and never
updates or deletes one.

## Owner setup, once

- **Actions may create pull requests** (Settings, Actions, General, Workflow permissions).
- **Secrets:** `SONAR_TOKEN`, also as a Dependabot secret.
  A missing token fails its job with a message naming the secret; it never passes as a skip.
- **SonarCloud:** project `mavrovde_viafrei-web` in organisation `mavrovde`, automatic analysis off.
- **The rulesets above, and branch protection with the required checks.**

## The lastmod map at the cut

`packages/web/src/generated/lastmod.json` dates each page of the page map for the sitemaps: a row
moves when the page's own words or pictures in that language change, never for a change of code
(the rule is at the top of `packages/web/scripts/lastmod.ts`). It is a release
artefact: no feature commit changes it, and at the release it must be current
(`scripts/check_lastmod_commits.sh`, run by `Site gates` on every pull request over its own
commits; on the release pull request, whose range moves the version, it also runs
`lastmod.ts --check-fresh`).

Nobody makes it by hand. Release Please rewrites its branch whenever `main` moves; `release-please.yml` then makes the map
from main's pages (the job `The page dates of the release pull request`, which may write nothing and runs no code of the
branch: that differs from main in version and changelog alone), commits it as
`chore(release): lastmod` (`scripts/commit-lastmod.sh`) and only then lets CI run. Should that job fail, CI on the release
pull request is red and names the two commands that make the map. So it is when a page was changed by hand on that branch.
Dates and approval follow the pull request that is open, whether the run changed it or not. When GitHub started no run of CI
or Security for its commit, `scripts/reopen-release-pr.sh` closes and opens it once: that is the event the runs start on.

The pre-release run comes last: a later commit on the branch needs a new one.

```bash
gh workflow run pre-release.yml --ref <the branch of the release pull request>
```

## The browser files of the releases before

A page names its browser files by their content, and a page of an earlier release may still be open in a browser or
stored by a search engine. So a release keeps serving the files of the releases before it for 14 days. Nobody names
them: `scripts/carry-previous.sh` finds the newest published release below the version being released, takes its image
by the digest its tag names, checks its signature and copies its files. That image brings what it carried itself; where
its list does not name the release before it, that release is taken too, three at most. A release that finds no earlier
one, or cannot read it, is refused. Before the tags move, `scripts/carried-stylesheet.sh` asks the built image for the
stylesheets of the releases it carried.

### The shared folder

During a switch two releases serve at once, and an instance of the older one cannot have the files of the newer in its
image. So the instances share a folder (`WEB_SHARED_ASSETS_DIR`, a volume of the deployment):

- **Before an instance serves**, a step of its own runs the same image and command with the argument `publish-assets`
  and the volume writable (`packages/web/src/server/publish-assets.ts`). It puts the release's `/_a/` files there, never over another content
  under the same name, and removes the files that no kept release names. Kept are the releases of the last
  `WEB_SHARED_ASSETS_KEEP_DAYS` days, a release's days beginning when another one takes its place, and always the
  `WEB_SHARED_ASSETS_KEEP_RELEASES` started last: after a rollout that was taken back the serving release is not
  started again, and must not count as replaced.
- **The site** has the volume read-only (`packages/web/src/server/shared-assets.ts`). It answers its own files from its
  own image, always, and asks the folder only for a name it does not have.
- **A folder that is missing, full or slow stops nothing.** The step says in the log what it could not do
  (`shared_assets_publish`, level 50) and ends well: a second process does the work, and is killed after
  `WEB_SHARED_ASSETS_PUBLISH_MAX_MS`, also while the folder hangs. The site answers another
  release's file with a 503 when the folder fails, and with the 404 of any unknown name when the folder has no such file.
  While a read of the folder has not ended in its time, the site does not ask the folder again.

The folder needs a file system with hard links, and every instance must reach it: a volume of the node is enough on one
node; with more nodes it has to be one that many nodes can mount at once.

The first release with the folder publishes what it carried as well, so the folder holds the releases before it from its
first day. An instance of a release before that one does not read the folder: the first switch is as every switch was.

**The carry stays beside the folder for one release.** To remove it after that: delete `scripts/carry-previous.sh`,
`scripts/carried-stylesheet.sh`, `packages/web/scripts/carry-assets.ts` and their tests; in `release.yml` the steps
that find the earlier files and that ask the image for their stylesheets, with the `build-contexts` entry and the
`WEB_ASSETS_PREVIOUS` argument; in `ci.yml` the self-test's step; in the `Dockerfile` the stage `web-assets-previous`
and the carry's three instructions; and the section above this one. A deployment without the folder needs the carry.

### What may be kept

Only a file that was sent may be kept by a browser or a cache in front: any other answer under `/_a/` is `no-store`
(`packages/web/src/server/assets.ts`).

## The pins (`images.pin`)

`images.pin` is the one file naming the released images this repository depends on, each by
version tag AND digest:

- `database`: the viafrei-database image that migrates the stack's throwaway database.
- `api`: the viafrei-api release the stack runs. The site's client, `packages/web/src/generated/api-operations.ts`,
  is generated from the contract of a release with
  `npx tsx packages/web/scripts/api-contract.ts <openapi.json> X.Y.Z` (the file is the release's asset) and may be
  newer than the pin; `packages/web/test/api-client.test.ts` holds both versions, and `images.pin` says why they differ.

To bump one: replace the line with the new `X.Y.Z@sha256:<digest>` (read with
`docker buildx imagetools inspect ghcr.io/mavrovde/<image>:X.Y.Z`), then run
`bash scripts/pins.sh lint`, `bash scripts/pins.sh check`, `npm run pinned`, `npm test` and
`bash scripts/stack-smoke.sh`. Un-skip any `pin-skew` case the new image settles, and update the
skips table in `docs/moved-from-viafrei.md` (`test/moved.test.ts` holds the two equal). A pin is
never `latest`, `edge` or a bare tag: `pins.sh lint` refuses each.

## Visual baselines

The visual test compares screenshots against `packages/web/e2e/__screenshots__/linux/`. They are
recorded on Linux only, in the amd64 Playwright container (on a laptop, never install a browser),
and `pre-release.yml` and `pages-nightly.yml` compare against them. To re-record after an intended change, let GitHub
render the pages that were meant to change, by their kinds in `packages/web/e2e/pages-tested.json`, or `all`:

```bash
gh workflow run pictures.yml --ref <branch> -f pages=news,station
gh run download <run id> --dir recorded   # look at each, then copy the PNGs into packages/web/e2e/__screenshots__/linux/
```

or render every one in the container:

```bash
npm run pinned
bash scripts/visual-container.sh --update   # writes packages/web/e2e/__screenshots__/linux/
```

and commit the changed PNGs in the same pull request as the change, saying why each moved. A release compares the pictures of the pages it
touches, also on a dispatch of `pre-release.yml` on any branch, and the night compares all; both upload the screenshots
that failed, as they were taken.
