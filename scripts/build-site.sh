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
# the cards (Install ... For developers) go into one wrapper that CSS fills as balanced columns, so no card leaves a hole
perl -0pi -e 's/(<section id="install-in-2-minutes")/<div class="cards">\n$1/; s/(<section id="credits-and-license")/<\/div>\n$1/' "$out/index.html"
grep -q '<div class="cards">' "$out/index.html"
grep -q '^</div>$' "$out/index.html"
touch "$out/.nojekyll"
test -s "$out/index.html"
grep -q 'releases/latest/download/goes-full-page.zip' "$out/index.html"
echo "site built: $out/index.html"
