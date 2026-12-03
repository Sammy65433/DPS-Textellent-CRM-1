#!/usr/bin/env bash
# Build the Rust/WASM search engine into src/search/wasm-pkg/.
#
# Prerequisites (one-time):
#   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
#   rustup target add wasm32-unknown-unknown
#   cargo install wasm-pack
#
# Usage: npm run build:wasm   (from frontend/)
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v wasm-pack >/dev/null 2>&1; then
  echo "error: wasm-pack not found. Install with: cargo install wasm-pack" >&2
  exit 1
fi

if ! rustup target list --installed 2>/dev/null | grep -q wasm32-unknown-unknown; then
  echo "Installing wasm32-unknown-unknown target..."
  rustup target add wasm32-unknown-unknown
fi

echo "Building wasm-search (release)..."
# --target web produces an ESM package with a default-init function, which is
# what searchEngine.js expects via dynamic import.
# Output goes to public/wasm/ so Vite copies it verbatim into dist/ (a relative
# src/ import would be ignored by @vite-ignore and 404 in production).
wasm-pack build ./wasm-search \
  --target web \
  --release \
  --out-dir ../public/wasm \
  --out-name search_wasm

# wasm-pack drops a .gitignore containing "*" in the out-dir; remove it so the
# built package is committed to git (Render does not run cargo).
# NOTE: wasm-pack resolves --out-dir relative to the crate (wasm-search/), but
# this script has already cd'd into frontend/ — so the path here differs.
rm -f ./public/wasm/.gitignore

echo "Done. WASM search engine -> public/wasm/"
