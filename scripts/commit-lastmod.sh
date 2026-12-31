#!/usr/bin/env bash
# commit-lastmod.sh BRANCH FILE: FILE becomes the page dates (lastmod.json) of the release pull request's BRANCH.
#
# Release Please writes its branch anew whenever main moves, and the dates of the pages (docs/RELEASING.md, "The lastmod
# map at the cut") must be those of the pages in it. release-please.yml makes them on that branch in a job that may write
# nothing, and this script commits them through the API, before the branch's CI is let run. It waits until the branch
# is read back with the new commit, so what runs next (approve-release-runs.sh) sees that one.
#
# Needs GH_TOKEN (contents: write) and GH_REPO. READBACK_ATTEMPTS and READBACK_PAUSE_S bound the wait (20 times, 3 s).
# Exit 0 committed, or the branch holds these dates already; 1 the branch was not read back with the commit, or the API
# refused; 2 a wrong call: not a release-please branch, or FILE is no map.
set -euo pipefail

MAP=packages/web/src/generated/lastmod.json
branch=${1:-} file=${2:-}
[[ $branch =~ ^release-please--[A-Za-z0-9._-]+$ ]] || { echo "FAIL: '$branch' is not a release-please branch" >&2; exit 2; }
: "${GH_REPO:?GH_REPO must name the repository}"
jq -e '.version == 2 and (.pages | length > 0)' "$file" > /dev/null || { echo "FAIL: '$file' is not a map of page dates" >&2; exit 2; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gh api -H "Accept: application/vnd.github.raw+json" "repos/$GH_REPO/contents/$MAP?ref=$branch" > "$work/now"
if cmp -s "$work/now" "$file"; then
  echo "the dates of the pages on $branch are current"
  exit 0
fi
blob=$(gh api "repos/$GH_REPO/contents/$MAP?ref=$branch" --jq .sha)
base64 < "$file" | tr -d '\n' > "$work/content"
jq -n --rawfile content "$work/content" --arg sha "$blob" --arg branch "$branch" \
  '{message: "chore(release): lastmod", content: $content, sha: $sha, branch: $branch}' > "$work/body"
commit=$(gh api -X PUT "repos/$GH_REPO/contents/$MAP" --input "$work/body" --jq .commit.sha)
[[ $commit =~ ^[0-9a-f]{40}$ ]] || { echo "FAIL: the commit of the dates was not made" >&2; exit 1; }
for ((i = 1; i <= ${READBACK_ATTEMPTS:-20}; i++)); do
  head=$(gh api "repos/$GH_REPO/branches/$branch" --jq .commit.sha) || head=""
  if [[ $head == "$commit" ]]; then
    echo "the dates of the pages are committed on $branch: $commit"
    exit 0
  fi
  sleep "${READBACK_PAUSE_S:-3}"
done
echo "FAIL: $branch was not read back at $commit" >&2
exit 1
