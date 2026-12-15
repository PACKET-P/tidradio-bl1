#!/bin/sh
# Assembles _site/, the GitHub Pages site: the demo terminal as the front page (index.html) plus the library it loads.
# demo/terminal.html loads ../dist/bl1.js; at the site root that becomes dist/bl1.js.
set -e
cd "$(dirname "$0")"
./build.sh >/dev/null
rm -rf _site
mkdir -p _site/dist
sed 's#\.\./dist/bl1\.js#dist/bl1.js#' demo/terminal.html > _site/index.html
grep -q 'src="dist/bl1.js"' _site/index.html || { echo "build-site: script path was not rewritten" >&2; exit 1; }
cp dist/bl1.js _site/dist/bl1.js
touch _site/.nojekyll
echo "wrote _site/ (index.html is the demo)"
