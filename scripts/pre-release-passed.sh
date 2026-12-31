#!/usr/bin/env bash
# pre-release-passed.sh SHA: did the pre-release run (pre-release.yml: the pages the change touches, in the browser
# and against their pictures) pass on EXACTLY the tree of SHA? What runs at night is night.sh's to ask.
#
# The release branch is run before it is merged, and the squash merge of an up-to-date branch has the branch's tree, so
# the tag needs no second run. Passes only when all of it holds:
#   - the newest dispatch of pre-release.yml, on any branch of this repository, whose commit has the tree of SHA is
#     completed and concluded success (a newer red, cancelled or unfinished run on that tree decides, not an older green);
#   - every job of that run concluded success (a skipped or cancelled one is no evidence), the fan-in `Pre-release` among
#     them.
# A run on any other tree proves nothing, whatever differs. Read-only gh api; needs GH_REPO and GH_TOKEN (actions: read).
# GH_BIN names another gh (the tests').
#
# exit: 0 passed · 1 refused, with what to run · 2 could not judge
set -euo pipefail

SHA=${1:-}
[[ $# -eq 1 && $SHA =~ ^[0-9a-f]{40}$ && ${GH_REPO:-} =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "usage: GH_REPO=owner/repo $0 <40-hex sha>" >&2; exit 2; }
GH=${GH_BIN:-gh}
FAN_IN="Pre-release"

refuse() {
  echo "::error::pre-release: $1" >&2
  echo "Run it on a branch that holds this tree (gh workflow run pre-release.yml --ref <branch>; main while it still stands at the commit), wait until it is green, then run the refused job again (docs/RELEASING.md)." >&2
  exit 1
}
unread() { echo "::error::pre-release: $1 could not be read" >&2; exit 2; }

tree=$("$GH" api "repos/$GH_REPO/git/commits/$SHA" --jq .tree.sha) || unread "the tree of $SHA"
[[ $tree =~ ^[0-9a-f]{40}$ ]] || unread "the tree of $SHA (got '$tree')"
run=$("$GH" api "repos/$GH_REPO/actions/workflows/pre-release.yml/runs?event=workflow_dispatch&per_page=100" \
  --jq "[.workflow_runs[] | select(.head_repository.full_name == \"$GH_REPO\" and .head_commit.tree_id == \"$tree\")] | sort_by(.created_at) | last // empty | \"\(.id) \(.status) \(.conclusion)\"") || unread "the runs of pre-release.yml"
[[ -n $run ]] || refuse "no run of pre-release.yml on the tree of $SHA ($tree) among the newest 100"
[[ $run =~ ^[0-9]+\ [a-z_]+\ [a-z_]+$ ]] || unread "the newest run on the tree $tree (got '$run')"
id=${run%% *}
[[ $run == "$id completed success" ]] || refuse "run $id on the tree of $SHA is '${run#* }', not 'completed success'"
jobs=$("$GH" api --paginate "repos/$GH_REPO/actions/runs/$id/jobs?per_page=100" --jq '.jobs[] | "\(.conclusion) \(.name)"') || unread "the jobs of run $id"
open=$(grep -v '^success ' <<<"$jobs" || true)
[[ -z $open ]] || refuse "run $id has a job that did not succeed ($(head -n 1 <<<"$open"))"
grep -qxF "success $FAN_IN" <<<"$jobs" || refuse "run $id has no job '$FAN_IN'"
echo "pre-release run $id passed on the tree of $SHA ($tree): $(grep -c . <<<"$jobs") jobs, each success" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
