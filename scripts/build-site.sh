#!/usr/bin/env bash
# Copy only what the website serves into a fresh directory (default: _site).
# CI tests this directory and Pages publishes it, so tests, docs and tooling stay out.
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/_site"
cd "$ROOT"
test -s vendor/pdfjs/pdf.min.mjs || { echo "Run scripts/prepare-pdfjs.sh first" >&2; exit 1; }
# The phase 0 game test page is useless without its compiler: never publish it half-built.
for f in bundle.js llvm-resources.tar.gz llvm.core.wasm.gz llvm.core2.wasm.gz llvm.core3.wasm.gz llvm.core4.wasm.gz VERSION; do
  test -s "game/vendor/clang/$f" || { echo "Run node scripts/prepare-clang.mjs first (missing game/vendor/clang/$f)" >&2; exit 1; }
done
# Pages load the page guides one chapter at a time from guides/, never the whole source files.
node scripts/build-guides.mjs
# The digital volume loads its lessons one chapter at a time from chapters/, never the source files.
node scripts/build-chapters.mjs
rm -rf -- "$OUT"
mkdir -p "$OUT"
cp -- *.html *.js *.css favicon.svg .nojekyll "$OUT/"
rm -- "$OUT/upper-page-guides.js" "$OUT/middle-page-guides.js"
rm -- "$OUT/digital-control-data.js" "$OUT/digital-measure-data.js" "$OUT/digital-embedded-data.js" "$OUT/digital-protect-data.js"
cp -R -- vendor digital workbench game guides chapters "$OUT/"
rm -rf -- "$OUT/digital/tests" "$OUT/workbench/tests" "$OUT/workbench/package.json"
# Written by the publish workflow just before packaging.
if [[ -f release-sha.txt ]]; then cp -- release-sha.txt "$OUT/"; fi
echo "Built _site: $(find "$OUT" -type f | wc -l) files"
