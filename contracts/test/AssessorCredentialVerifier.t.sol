// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {AssessorCredentialVerifier} from "../src/AssessorCredentialVerifier.sol";
import {AssessorProofFixture as F} from "./fixtures/AssessorProofFixture.sol";

contract AssessorCredentialVerifierTest is Test {
    AssessorCredentialVerifier internal verifier;

    function setUp() public {
        verifier = new AssessorCredentialVerifier();
    }

    function _signals() internal pure returns (uint256[8] memory) {
        return [
            F.NULLIFIER,
            F.ISSUER_AX,
            F.ISSUER_AY,
            F.NAME_FIELD,
            F.CATEGORIES,
            F.EXPIRY,
            F.NOW,
            uint256(uint160(F.WALLET))
        ];
    }

    function test_AcceptsFixtureProof() public view {
        assertTrue(verifier.verifyProof(F.a(), F.b(), F.c(), _signals()));
    }

    function test_RejectsSwappedWallet() public view {
        uint256[8] memory signals = _signals();
        signals[7] = uint256(uint160(address(0xBEEF)));
        assertFalse(verifier.verifyProof(F.a(), F.b(), F.c(), signals));
    }
}
