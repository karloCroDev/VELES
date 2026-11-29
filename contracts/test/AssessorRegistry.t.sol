// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {AssessorRegistry, IAssessorCredentialVerifier} from "../src/AssessorRegistry.sol";
import {AssessorCredentialVerifier} from "../src/AssessorCredentialVerifier.sol";
import {AssessorProofFixture as F} from "./fixtures/AssessorProofFixture.sol";

contract AssessorRegistryTest is Test {
    AssessorRegistry internal registry;
    address internal superAdmin = makeAddr("superAdmin");
    address internal assessor = F.WALLET;

    function setUp() public {
        IAssessorCredentialVerifier verifier = IAssessorCredentialVerifier(address(new AssessorCredentialVerifier()));
        registry = new AssessorRegistry(verifier, F.ISSUER_AX, F.ISSUER_AY, superAdmin);
        vm.warp(F.NOW + 60);
    }

    function _proof() internal pure returns (AssessorRegistry.AssessorProof memory) {
        return AssessorRegistry.AssessorProof({
            nullifier: F.NULLIFIER,
            name: F.NAME_FIELD,
            categories: F.CATEGORIES,
            expiry: F.EXPIRY,
            timestamp: F.NOW,
            a: F.a(),
            b: F.b(),
            c: F.c()
        });
    }

    function _register() internal {
        vm.prank(assessor);
        registry.register(_proof());
    }

    function test_RegisterWithFixtureProofStoresAssessor() public {
        vm.expectEmit(address(registry));
        emit AssessorRegistry.AssessorRegistered(assessor, F.NAME_FIELD, F.CATEGORIES, F.EXPIRY, F.NULLIFIER);
        _register();

        AssessorRegistry.Assessor memory record = registry.getAssessor(assessor);
        assertEq(record.name, F.NAME_FIELD);
        assertEq(record.categories, F.CATEGORIES);
        assertEq(record.expiry, F.EXPIRY);
        assertTrue(record.active);
        assertEq(record.completedJobs, 0);
        assertTrue(registry.usedNullifiers(F.NULLIFIER));
    }

    function test_RevertsForExpiredCredential() public {
        vm.warp(F.EXPIRY);
        vm.prank(assessor);
        vm.expectRevert(AssessorRegistry.ExpiredCredential.selector);
        registry.register(_proof());
    }

    function test_RevertsForWrongIssuerKey() public {
        vm.prank(superAdmin);
        registry.setIssuerPublicKey(F.ISSUER_AX + 1, F.ISSUER_AY);
        vm.prank(assessor);
        vm.expectRevert(AssessorRegistry.InvalidAssessorProof.selector);
        registry.register(_proof());
    }

    function test_RevertsForReusedNullifier() public {
        _register();
        vm.prank(assessor);
        vm.expectRevert(AssessorRegistry.NullifierUsed.selector);
        registry.register(_proof());
    }

    function test_RevertsForWrongSender() public {
        vm.prank(makeAddr("impostor"));
        vm.expectRevert(AssessorRegistry.InvalidAssessorProof.selector);
        registry.register(_proof());
    }

    function test_RevertsForStaleOrFutureNow() public {
        vm.warp(F.NOW + registry.PROOF_MAX_AGE());
        vm.prank(assessor);
        vm.expectRevert(AssessorRegistry.StaleAssessorProof.selector);
        registry.register(_proof());

        vm.warp(F.NOW - 1);
        vm.prank(assessor);
        vm.expectRevert(AssessorRegistry.StaleAssessorProof.selector);
        registry.register(_proof());
    }

    function test_IsEligibleFollowsCategoryBitmaskAndExpiry() public {
        assertFalse(registry.isEligible(assessor, 0));
        _register();
        // CATEGORIES = 0b10_0000_1001 = bits 0, 3 and 9 (9 = jedrilica, above one byte).
        assertTrue(registry.isEligible(assessor, 0));
        assertTrue(registry.isEligible(assessor, 3));
        assertTrue(registry.isEligible(assessor, 9));
        assertFalse(registry.isEligible(assessor, 1));
        assertFalse(registry.isEligible(assessor, 8));
        assertFalse(registry.isEligible(assessor, 13));
        vm.warp(F.EXPIRY);
        assertFalse(registry.isEligible(assessor, 0));
    }

    function test_SuperAdminRevokesAssessorWithReason() public {
        _register();
        vm.expectEmit(address(registry));
        emit AssessorRegistry.AssessorRevoked(assessor, "Licenca oduzeta");
        vm.prank(superAdmin);
        registry.revokeAssessor(assessor, "Licenca oduzeta");
        assertFalse(registry.isEligible(assessor, 0));
        assertFalse(registry.getAssessor(assessor).active);
    }

    function test_NonAdminCannotRevokeOrRotateIssuerKey() public {
        _register();
        vm.startPrank(assessor);
        vm.expectRevert();
        registry.revokeAssessor(assessor, "x");
        vm.expectRevert();
        registry.setIssuerPublicKey(1, 2);
        vm.stopPrank();
        assertTrue(registry.isEligible(assessor, 0));
    }

    function test_SuperAdminRotatesIssuerKey() public {
        vm.expectEmit(address(registry));
        emit AssessorRegistry.IssuerPublicKeyRotated(1, 2);
        vm.prank(superAdmin);
        registry.setIssuerPublicKey(1, 2);
        assertEq(registry.issuerAx(), 1);
        assertEq(registry.issuerAy(), 2);
    }

    function test_OnlyJobMarketRoleUpdatesCounters() public {
        _register();
        address market = makeAddr("jobMarket");
        vm.startPrank(superAdmin);
        registry.grantRole(registry.JOB_MARKET(), market);
        vm.stopPrank();

        vm.startPrank(market);
        registry.recordCompletedJob(assessor);
        registry.recordCompletedJob(assessor);
        registry.recordDisputedJob(assessor);
        registry.recordMissedJob(assessor);
        vm.stopPrank();

        AssessorRegistry.Assessor memory record = registry.getAssessor(assessor);
        assertEq(record.completedJobs, 2);
        assertEq(record.disputedJobs, 1);
        assertEq(record.missedJobs, 1);

        vm.startPrank(superAdmin);
        vm.expectRevert();
        registry.recordCompletedJob(assessor);
        vm.expectRevert();
        registry.recordDisputedJob(assessor);
        vm.expectRevert();
        registry.recordMissedJob(assessor);
        vm.stopPrank();
    }
}
