#!/usr/bin/env bash
# mutation-night.sh needed | report: the two questions of the nightly run of every mutant (mutation.yml), as in viafrei-api.
#
#   needed   prints run=true or run=false. A run by hand is always needed. The one by schedule is not when a run by
#            schedule or by hand passed on this very commit already: main has not changed since. An answer GitHub does
#            not give is run=true, so a night is never left out by mistake.
#   report   the run is red: comments the open issue TITLE that this workflow opened, or opens it for ASSIGNEE. The text
#            names the jobs that did not pass; the mutants that live are annotations and the summary of the run.
#
# Needs GH_REPO, GH_TOKEN (needed: actions: read; report: that and issues: write), GITHUB_EVENT_NAME, GITHUB_SHA and,
# for report, GITHUB_RUN_ID. GH_BIN names another gh (test/mutation-night.test.ts).
# Exit 0 done, 1 GitHub refused the report, 2 a wrong call.
set -euo pipefail

GH=${GH_BIN:-gh}
TITLE='The nightly mutation run is red'
WORKFLOW=mutation.yml
[[ ${GH_REPO:-} =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && ${GITHUB_SHA:-} =~ ^[0-9a-f]{40}$ && $# -eq 1 ]] || { echo "usage: GH_REPO=owner/name GITHUB_SHA=<commit> $0 needed|report" >&2; exit 2; }

needed() {
  local green
  if [[ ${GITHUB_EVENT_NAME:-} != schedule ]]; then echo "run=true"; return; fi
  # a pull request's run judges only what it changes, so its green one is no night
  if ! green=$("$GH" api "repos/$GH_REPO/actions/workflows/$WORKFLOW/runs?head_sha=$GITHUB_SHA&status=success&per_page=100" --jq '[.workflow_runs[] | select(.event == "schedule" or .event == "workflow_dispatch")] | length') || [[ ! $green =~ ^[0-9]+$ ]]; then
    echo "::warning::the runs of $WORKFLOW could not be read: the mutants are run" >&2
    green=0
  fi
  if [[ $green -gt 0 ]]; then
    echo "no commit since the last green run of every mutant ($GITHUB_SHA): nothing to run" >&2
    echo "run=false"
  else
    echo "run=true"
  fi
}

report() {
  local run=${GITHUB_RUN_ID:-} jobs issue body
  local -a args
  [[ $run =~ ^[0-9]+$ ]] || { echo "report needs GITHUB_RUN_ID" >&2; exit 2; }
  jobs=$("$GH" api --paginate "repos/$GH_REPO/actions/runs/$run/jobs?per_page=100" \
    --jq '.jobs[] | select(.conclusion != null and .conclusion != "success" and .conclusion != "skipped") | "- \(.name): \(.conclusion)"') || jobs="- the jobs could not be read"
  body="The run of every mutant on commit $GITHUB_SHA is red: a mutant lives, or a job did not finish. The run names each one with its file, line and change.

${GITHUB_SERVER_URL:-https://github.com}/$GH_REPO/actions/runs/$run

Jobs that did not pass:
${jobs:-- none is named}

A mutant that lives is a missing test of a behaviour. The next night runs every mutant again; by hand: \`gh workflow run $WORKFLOW --ref main\`."
  # only an issue this workflow opened: anybody can open one with the same title
  issue=$("$GH" api --paginate "repos/$GH_REPO/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100" \
    --jq ".[] | select(.pull_request == null and .title == \"$TITLE\") | .number") || issue=unreadable
  issue=${issue%%$'\n'*}
  [[ $issue =~ ^[0-9]*$ ]] || { echo "::error::the open issues could not be read"; exit 1; }
  if [[ -n $issue ]]; then
    "$GH" api "repos/$GH_REPO/issues/$issue/comments" -f "body=$body" --jq '.html_url' || { echo "::error::issue $issue could not be commented"; exit 1; }
    return
  fi
  args=(-f "title=$TITLE" -f "body=$body")
  if [[ -n ${ASSIGNEE:-} ]]; then args+=(-f "assignees[]=$ASSIGNEE"); fi
  "$GH" api "repos/$GH_REPO/issues" "${args[@]}" --jq '.html_url' || { echo "::error::the issue could not be opened"; exit 1; }
}

case $1 in
  needed) needed ;;
  report) report ;;
  *) echo "usage: $0 needed|report" >&2; exit 2 ;;
esac
