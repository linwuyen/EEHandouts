#!/usr/bin/env bash
# Copy only what the website serves into a fresh directory (default: _site).
# CI tests this directory and Pages publishes it, so tests, docs and tooling stay out.
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/_site"
cd "$ROOT"
test -s vendor/pdfjs/pdf.min.mjs || { echo "Run scripts/prepare-pdfjs.sh first" >&2; exit 1; }
rm -rf -- "$OUT"
mkdir -p "$OUT"
cp -- *.html *.js *.css favicon.svg .nojekyll "$OUT/"
cp -R -- vendor digital workbench "$OUT/"
rm -rf -- "$OUT/digital/tests" "$OUT/workbench/tests" "$OUT/workbench/package.json"
# Written by the publish workflow just before packaging.
if [[ -f release-sha.txt ]]; then cp -- release-sha.txt "$OUT/"; fi
echo "Built _site: $(find "$OUT" -type f | wc -l) files"
