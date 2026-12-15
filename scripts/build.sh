#!/usr/bin/env bash
# Builds dist/goes-full-page/ and dist/goes-full-page-v<version>.zip from the runtime files.
# Works with macOS bash 3.2 and on Linux runners; needs only sed, grep, cp, zip and a sha256 tool
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=goes-full-page
MANIFEST=manifest.json

mv_line=$(grep -E '"manifest_version"[[:space:]]*:' "$MANIFEST" | head -1)
mv=$(printf '%s' "$mv_line" | sed -E 's/.*:[[:space:]]*([0-9]+).*/\1/')
if [ "$mv" != "3" ]; then
  echo "manifest_version is '$mv', expected 3" >&2
  exit 1
fi
version=$(grep -E '"version"[[:space:]]*:' "$MANIFEST" | head -1 | sed -E 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/')
if ! printf '%s' "$version" | grep -Eq '^[0-9]+(\.[0-9]+){0,3}$'; then
  echo "cannot read a version from $MANIFEST (got '$version')" >&2
  exit 1
fi

out="dist/$NAME"
zip_path="dist/$NAME-v$version.zip"
rm -rf "$out" "$zip_path"
mkdir -p "$out"

cp "$MANIFEST" LICENSE "$out/"
for f in *.html *.js *.css; do
  [ -e "$f" ] && cp "$f" "$out/"
done
cp -R icons "$out/"
[ -d vendor ] && cp -R vendor "$out/"
[ -f THIRD_PARTY_NOTICES.md ] && cp THIRD_PARTY_NOTICES.md "$out/"

(cd dist && zip -qrX "$NAME-v$version.zip" "$NAME")

if command -v shasum >/dev/null 2>&1; then
  sum=$(shasum -a 256 "$zip_path" | cut -d' ' -f1)
else
  sum=$(sha256sum "$zip_path" | cut -d' ' -f1)
fi
echo "$zip_path"
echo "sha256 $sum"
