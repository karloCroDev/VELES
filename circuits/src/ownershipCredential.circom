pragma circom 2.2.0;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/eddsaposeidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

// Proves the Client holds a Registry ownership Credential for `category`, bound to `wallet`,
// that has not expired at `now`, without revealing the vehicle identifier (vinHash) or salt.
// Public signals (in order): [vehicleCommitment, registryAx, registryAy, category, now, wallet].
template OwnershipCredential() {
    // Public inputs
    signal input registryAx;
    signal input registryAy;
    signal input category;
    signal input now;
    signal input wallet;

    // Private Credential fields
    signal input vinHash;
    signal input salt;
    signal input expiry;
    signal input sigR8x;
    signal input sigR8y;
    signal input sigS;

    signal output vehicleCommitment;

    // ownerCommitment = Poseidon(wallet): the Credential only verifies for its owner's msg.sender.
    component owner = Poseidon(1);
    owner.inputs[0] <== wallet;

    component message = Poseidon(5);
    message.inputs[0] <== vinHash;
    message.inputs[1] <== category;
    message.inputs[2] <== salt;
    message.inputs[3] <== owner.out;
    message.inputs[4] <== expiry;

    component signature = EdDSAPoseidonVerifier();
    signature.enabled <== 1;
    signature.Ax <== registryAx;
    signature.Ay <== registryAy;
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

    component commitment = Poseidon(2);
    commitment.inputs[0] <== vinHash;
    commitment.inputs[1] <== salt;
    vehicleCommitment <== commitment.out;
}

component main {public [registryAx, registryAy, category, now, wallet]} = OwnershipCredential();
