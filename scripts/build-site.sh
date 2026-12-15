#!/usr/bin/env bash
# Builds the GitHub Pages site (dist/site/index.html) from README.md with pandoc
set -euo pipefail
cd "$(dirname "$0")/.."
out=dist/site
rm -rf "$out"
mkdir -p "$out/assets"
cp assets/icon.svg "$out/assets/"
cp site/style.css "$out/style.css"
pandoc README.md -f gfm -t html5 -s --section-divs \
  --metadata title="daggerok goes full page - save a whole web page as one PNG" \
  --metadata lang=en \
  --css style.css \
  --template site/template.html \
  -o "$out/index.html"
touch "$out/.nojekyll"
test -s "$out/index.html"
grep -q 'releases/latest/download/goes-full-page.zip' "$out/index.html"
echo "site built: $out/index.html"
