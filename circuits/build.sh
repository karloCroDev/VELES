#!/usr/bin/env bash
# Builds the Groth16 artifacts for every Credential circuit:
#   browser proving files (.wasm, .zkey, vkey) -> public/circuits/
#   Solidity verifier                         -> contracts/src/<Name>Verifier.sol
set -euo pipefail
cd "$(dirname "$0")/.."

SNARKJS="node_modules/.bin/snarkjs"
BUILD="circuits/build"
# circuit name -> Solidity verifier contract name
CIRCUITS=(
  "ownershipCredential:OwnershipCredentialVerifier"
  "assessorCredential:AssessorCredentialVerifier"
)
# shortcut: beacon-only trusted setup with a fixed public beacon (no secret contributions), so
# every checkout regenerates the same zkey as the committed verifier. Insecure, local/demo only;
# run a real phase-2 ceremony on a public Powers of Tau before any production deploy.
BEACON="0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20"
POWER=14

mkdir -p "$BUILD" public/circuits

if [ ! -f "$BUILD/pot${POWER}_final.ptau" ]; then
  "$SNARKJS" powersoftau new bn128 "$POWER" "$BUILD/pot${POWER}_0.ptau"
  "$SNARKJS" powersoftau beacon "$BUILD/pot${POWER}_0.ptau" "$BUILD/pot${POWER}_1.ptau" "$BEACON" 10 -n=veles-dev
  "$SNARKJS" powersoftau prepare phase2 "$BUILD/pot${POWER}_1.ptau" "$BUILD/pot${POWER}_final.ptau"
  rm "$BUILD/pot${POWER}_0.ptau" "$BUILD/pot${POWER}_1.ptau"
fi

for entry in "${CIRCUITS[@]}"; do
  NAME="${entry%%:*}"
  VERIFIER="${entry##*:}"
  circom "circuits/src/$NAME.circom" --r1cs --wasm -l node_modules -o "$BUILD"
  "$SNARKJS" groth16 setup "$BUILD/$NAME.r1cs" "$BUILD/pot${POWER}_final.ptau" "$BUILD/${NAME}_0.zkey"
  "$SNARKJS" zkey beacon "$BUILD/${NAME}_0.zkey" "$BUILD/$NAME.zkey" "$BEACON" 10 -n=veles-dev

  cp "$BUILD/${NAME}_js/$NAME.wasm" "public/circuits/$NAME.wasm"
  cp "$BUILD/$NAME.zkey" "public/circuits/$NAME.zkey"
  "$SNARKJS" zkey export verificationkey "$BUILD/$NAME.zkey" "public/circuits/$NAME.vkey.json"
  "$SNARKJS" zkey export solidityverifier "$BUILD/$NAME.zkey" "$BUILD/verifier.sol"
  sed -e "s/contract Groth16Verifier/contract $VERIFIER/" \
    -e 's/^pragma solidity .*/pragma solidity ^0.8.28;/' \
    "$BUILD/verifier.sol" > "contracts/src/$VERIFIER.sol"
done
