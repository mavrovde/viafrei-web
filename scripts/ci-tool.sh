#!/usr/bin/env bash
# Installs one pinned CI tool from its GitHub release, checked against its sha256, into "$CI_TOOL_DIR"
# (default "$RUNNER_TEMP/bin"), and prints the binary's path. The release binary replaces the Docker Hub
# image each tool ran from: Docker Hub refused the runners' anonymous pulls on 2026-12-16 ("too many failed
# login attempts", then "unauthorized"), which failed Lint on main and held the release.
#
#   scripts/ci-tool.sh actionlint|trivy|gitleaks
#
# Each pin is the release's own asset and the sha256 its checksums file names, checked again against the
# downloaded asset when the pin was set. A download that does not match is refused (exit 1), never run.
# Bumped by hand (SECURITY.md, "Tools bumped by hand"); test/workflows.test.ts holds every pin's shape.
set -euo pipefail

tool="${1:-}"
case "$tool" in
  actionlint)
    repo="rhysd/actionlint"; version="1.7.7"
    asset="actionlint_1.7.7_linux_amd64.tar.gz"
    sha256="023070a287cd8cccd71515fedc843f1985bf96c436b7effaecce67290e7e0757"
    ;;
  trivy)
    repo="aquasecurity/trivy"; version="0.76.0"
    asset="trivy_0.76.0_Linux-64bit.tar.gz"
    sha256="e24b1c51293c1b15e4ba8d45bbc7891ba053f90278ec2698f3562c993e145fe7"
    ;;
  gitleaks)
    repo="gitleaks/gitleaks"; version="8.30.1"
    asset="gitleaks_8.30.1_linux_x64.tar.gz"
    sha256="551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb"
    ;;
  *)
    echo "usage: scripts/ci-tool.sh actionlint|trivy|gitleaks" >&2
    exit 2
    ;;
esac

dir="${CI_TOOL_DIR:-${RUNNER_TEMP:?RUNNER_TEMP or CI_TOOL_DIR must be set}/bin}"
mkdir -p "$dir"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

url="https://github.com/$repo/releases/download/v$version/$asset"
# HTTPS only, the redirect to the release CDN included
curl -fsSL --proto '=https' --proto-redir '=https' --tlsv1.2 --retry 3 --retry-delay 5 --max-time 120 -o "$work/$asset" "$url"
got="$(sha256sum "$work/$asset" | cut -d' ' -f1)"
if [ "$got" != "$sha256" ]; then
  echo "✗ $tool $version: $asset has sha256 $got, the pin is $sha256: refused" >&2
  exit 1
fi
tar -xzf "$work/$asset" -C "$work" "$tool"
install -m 0755 "$work/$tool" "$dir/$tool"
echo "$dir/$tool"
