pragma circom 2.2.0;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/eddsaposeidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

// Proves the Assessor holds an Issuer Credential for `nameField` and `categories` that has not
// expired at `now`, without revealing the licence (licenceHash) or assessorSecret.
// Public signals (in order):
//   [nullifier, issuerAx, issuerAy, nameField, categories, expiry, now, wallet].
template AssessorCredential() {
    // Public inputs
    signal input issuerAx;
    signal input issuerAy;
    signal input nameField;
    signal input categories;
    signal input expiry;
    signal input now;
    signal input wallet;

    // Private Credential fields
    signal input licenceHash;
    signal input assessorSecret;
    signal input sigR8x;
    signal input sigR8y;
    signal input sigS;

    signal output nullifier;

    component commitment = Poseidon(1);
    commitment.inputs[0] <== assessorSecret;

    component message = Poseidon(5);
    message.inputs[0] <== licenceHash;
    message.inputs[1] <== nameField;
    message.inputs[2] <== categories;
    message.inputs[3] <== expiry;
    message.inputs[4] <== commitment.out;

    component signature = EdDSAPoseidonVerifier();
    signature.enabled <== 1;
    signature.Ax <== issuerAx;
    signature.Ay <== issuerAy;
    signature.R8x <== sigR8x;
    signature.R8y <== sigR8y;
    signature.S <== sigS;
    signature.M <== message.out;

    // Range-check timestamps so LessThan cannot be fooled by field wrap-around.
    component nowBits = Num2Bits(64);
    nowBits.in <== now;
    component expiryBits = Num2Bits(64);
    expiryBits.in <== expiry;

    component notExpired = LessThan(64);
    notExpired.in[0] <== now;
    notExpired.in[1] <== expiry;
    notExpired.out === 1;

    // wallet is not signed: the Assessor binds each proof to their msg.sender. The quadratic
    // constraint keeps the public input in the proof so it cannot be swapped after proving.
    signal walletSquare;
    walletSquare <== wallet * wallet;

    component nullifierHash = Poseidon(2);
    nullifierHash.inputs[0] <== assessorSecret;
    nullifierHash.inputs[1] <== 1;
    nullifier <== nullifierHash.out;
}

component main {public [issuerAx, issuerAy, nameField, categories, expiry, now, wallet]} = AssessorCredential();
