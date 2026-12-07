#!/bin/sh
# Builds modules/js-runner.wasm: the JavaScript engine that runs OpenEvents modules in
# the modulehost's sandbox. Needs the wasm32-wasip1 target (rustup target add wasm32-wasip1).
set -e
cd "$(dirname "$0")"
cargo build --release --target wasm32-wasip1
cp target/wasm32-wasip1/release/openevents-js-runner.wasm ../js-runner.wasm
