#!/usr/bin/env bash
# scripts/carry-previous.test.sh — carry-previous.sh finds the releases before a version by itself and can say NO, and
# carried-stylesheet.sh sees a missing file. Hermetic: docker, cosign and gh are stubs over planted images.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
pass=0; fail=0
ok() { if [[ "$2" -eq 0 ]]; then pass=$((pass + 1)); else echo "  ✗ $1" >&2; fail=$((fail + 1)); fi; }
IMG=ghcr.io/example/site
hex() { printf "$1%.0s" $(seq 1 64); }

# an image of version $1, digest letter $2, that carried the images of the letters $3
image() {
  local d="$T/images/$(hex "$2")" prev="" l
  mkdir -p "$d/client/_a"; printf 'css of %s' "$1" > "$d/client/_a/site.$2.css"
  for l in $3; do prev="$prev${prev:+,}\"$IMG@sha256:$(hex "$l")\""; done
  printf '{"version":1,"previous":[%s],"carried":{}}' "$prev" > "$d/carried-assets.json"
  printf '%s sha256:%s\n' "$IMG:$1" "$(hex "$2")" >> "$T/tags"
  printf '%s sha256:%s\n' "$1" "$(hex "$2")" >> "$T/signed"
}
cat > "$T/docker" <<EOF
#!/usr/bin/env bash
case "\$1" in
  buildx) d=\$(awk -v r="\$4" '\$1 == r { print \$2 }' "$T/tags"); [[ -n "\$d" ]] || exit 1; printf '{"digest":"%s"}\n' "\$d" ;;
  pull) [[ ! -e "$T/nopull" ]] ;;
  create) echo "\${4##*@sha256:}" ;;
  cp) cp -R "$T/images/\${2%%:*}" "\$3" ;;
  rm) ;;
  *) exit 9 ;;
esac
EOF
cat > "$T/cosign" <<EOF
#!/usr/bin/env bash
v="\${4##*refs/tags/v}"
[[ "\$4" == "https://github.com/example/site/.github/workflows/release.yml@refs/tags/v\$v" ]] && grep -qxF "\$v \${2##*@}" "$T/signed"
EOF
cat > "$T/gh" <<EOF
#!/usr/bin/env bash
[[ ! -e "$T/nogh" ]] && cat "$T/releases"
EOF
chmod +x "$T/docker" "$T/cosign" "$T/gh"
run() { rm -rf "$T/out"; GH_REPO=example/site CARRY_DOCKER="$T/docker" CARRY_COSIGN="$T/cosign" CARRY_GH="$T/gh" bash "$HERE/carry-previous.sh" "$IMG" "$1" "$T/out" > "$T/refs" 2> "$T/err"; echo $?; }
refs() { sed 's/.*sha256:\(.\).*/\1/' "$T/refs" | tr -d '\n'; }

image 0.9.0 9 ""; image 0.37.1 a ""; image 0.38.0 b ""; image 0.39.0 c ""; image 0.40.0 d "c b a"; image 0.41.0 e "d"
printf 'v%s\n' 0.9.0 0.41.0 0.38.0 0.39.0 0.37.1 0.40.0 0.42.0-rc.1 > "$T/releases"

[[ "$(run 0.41.0)" = 0 && "$(refs)" = d ]]; ok "the newest release before this one alone, where its list names the one before it" $?
[[ -f "$T/out/app/packages/web/dist/$(hex d)/client/_a/site.d.css" ]]; ok "its files stand where the build reads them" $?
[[ "$(run 0.42.0)" = 0 && "$(refs)" = e ]]; ok "the next release finds the next one: nothing is named by hand" $?
[[ "$(run 0.40.0)" = 0 && "$(refs)" = cba ]]; ok "a gap in the chain brings the releases before it too, at most three" $?
[[ "$(run 0.38.0)" = 0 && "$(refs)" = a9 ]]; ok "versions are compared as numbers (0.9.0 is older than 0.37.1), a later one is never carried" $?
[[ "$(run 0.9.0)" = 2 ]] && grep -q "no published release before" "$T/err"; ok "no earlier release is refused" $?
touch "$T/nogh"; [[ "$(run 0.41.0)" = 2 ]]; ok "releases that cannot be read are refused" $?; rm "$T/nogh"
touch "$T/nopull"; [[ "$(run 0.41.0)" = 2 ]]; ok "an image that does not pull is refused" $?; rm "$T/nopull"
cp "$T/signed" "$T/signed.all"; sed "s/^0.40.0 .*/0.40.0 sha256:$(hex f)/" "$T/signed.all" > "$T/signed"
[[ "$(run 0.41.0)" = 2 ]] && grep -q "is not signed" "$T/err"; ok "an image this repository's release did not sign is refused" $?; cp "$T/signed.all" "$T/signed"
printf 'v0.41.5\n' >> "$T/releases"; [[ "$(run 0.42.0)" = 2 ]]; ok "a release whose image is not in the registry is refused, never passed over" $?
rm "$T/images/$(hex d)/client/_a/site.d.css"; [[ "$(run 0.41.0)" = 2 ]]; ok "an image without a stylesheet is refused" $?
printf x > "$T/images/$(hex d)/client/_a/site.d.css"; rm "$T/images/$(hex d)/carried-assets.json"; [[ "$(run 0.41.0)" = 2 ]]; ok "an image without its list is refused" $?
GH_REPO=example/site bash "$HERE/carry-previous.sh" "$IMG" latest "$T/x" > /dev/null 2>&1; [[ $? = 64 ]]; ok "a word for a version is a usage error" $?

held() { CARRY_DOCKER="$T/docker" bash "$HERE/carried-stylesheet.sh" "$IMG@sha256:$(hex "$1")" "$IMG@sha256:$(hex "$2")" > "$T/out.txt" 2>&1; echo $?; }
[[ "$(held b a)" = 1 ]] && grep -q "site.a.css" "$T/out.txt"; ok "an image without the stylesheet of the release before is told" $?
cp "$T/images/$(hex a)/client/_a/site.a.css" "$T/images/$(hex b)/client/_a/"; [[ "$(held b a)" = 0 ]]; ok "one that holds it passes" $?
printf other > "$T/images/$(hex b)/client/_a/site.a.css"; [[ "$(held b a)" = 1 ]]; ok "other bytes under its name are told" $?

echo "carry-previous self-test: $pass passed, $fail failed"
[[ "$fail" -eq 0 ]]
