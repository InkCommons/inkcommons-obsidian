#!/bin/sh
# Rebuilds the vendored recogniser from a pinned InkCommons Recognition revision.
# Usage: vendor/recognition/rebuild.sh   (ENGINE_DIR defaults to ../inkcommons-recognition)
# Same recipe as the website (inkcommons.github.io recognition/build/rebuild.sh):
# release build with LTO, stripped symbols, remapped paths, no Binaryen pass.
# The weights are not vendored: the plugin downloads them on consent (see src/recognition/model.ts).
set -eu
cd "$(dirname "$0")"
engine=${ENGINE_DIR:-../../../inkcommons-recognition}
# M2.7b: outputType (ADR 0026) and the 133-class alphabet, plus the opt-in debug
# output of ADR 0029 (M4.5). The model pinned in src/recognition/model.ts must use
# the same alphabet.
revision=d6c7f0dc6db813217796a7ddb1971875d5cd9dff
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$engine" archive "$revision" crates Cargo.toml Cargo.lock LICENSE > "$tmp/engine.tar"
tar -xf "$tmp/engine.tar" -C "$tmp"
(
    cd "$tmp"
    export CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_STRIP=symbols
    export RUSTFLAGS="--remap-path-prefix=$tmp=engine --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=registry"
    cargo build --locked --release --target-dir target --target wasm32-unknown-unknown -p inkcommons-wasm
)
cp "$tmp/target/wasm32-unknown-unknown/release/inkcommons_wasm.wasm" recognizer.wasm
cp "$tmp/crates/wasm/js/recognizer.mjs" "$tmp/crates/wasm/js/recognizer.d.mts" .
cp "$tmp/LICENSE" LICENSE
chmod 644 recognizer.wasm recognizer.mjs recognizer.d.mts LICENSE
{
    echo "revision=$revision"
    rustc -V
    cargo -V
    sha256sum recognizer.wasm recognizer.mjs recognizer.d.mts
} > build.txt
cat build.txt
