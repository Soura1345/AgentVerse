#!/bin/sh
# Read-only verification of both binaries. Build with the pinned Stellar CLI first.
set -eu
: "${REGISTRY_ID:?Set candidate registry}"
: "${ESCROW_V2_ID:?Set candidate escrow}"
test "${STELLAR_NETWORK:-testnet}" = testnet
cd "$(dirname "$0")/../soroban"
dir=$(mktemp -d)
trap 'rm -f "$dir/agent_registry.wasm" "$dir/escrow_v2.wasm"; rmdir "$dir"' EXIT
for name in agent_registry escrow_v2; do
  contract=$REGISTRY_ID
  if [ "$name" = escrow_v2 ]; then contract=$ESCROW_V2_ID; fi
  stellar contract fetch --network testnet --id "$contract" --out-file "$dir/$name.wasm"
  cmp "$dir/$name.wasm" "target/wasm32v1-none/release/$name.wasm"
  shasum -a 256 "$dir/$name.wasm"
done
