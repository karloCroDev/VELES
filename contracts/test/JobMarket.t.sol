// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {MockEURC} from "../src/MockEURC.sol";
import {JobMarket, IOwnershipCredentialVerifier} from "../src/JobMarket.sol";
import {OwnershipCredentialVerifier} from "../src/OwnershipCredentialVerifier.sol";
import {OwnershipProofFixture as F} from "./fixtures/OwnershipProofFixture.sol";

contract JobMarketTest is Test {
    MockEURC internal meurc;
    IOwnershipCredentialVerifier internal verifier;
    JobMarket internal market;

    address internal superAdmin = makeAddr("superAdmin");
    address internal client = F.WALLET;
    address internal stranger = makeAddr("stranger");

    bytes32 internal constant DESCRIPTION_HASH = keccak256("encrypted description");
    string internal constant DESCRIPTION_CID = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
    string internal constant PUBLIC_SUMMARY = "Sudar na raskrizju, prednji dio";
    uint256 internal constant CAR_PRICE = 100 * 10 ** 6;

    function setUp() public {
        meurc = new MockEURC();
        verifier = IOwnershipCredentialVerifier(address(new OwnershipCredentialVerifier()));
        market = new JobMarket(meurc, verifier, F.REGISTRY_AX, F.REGISTRY_AY, superAdmin);

        vm.startPrank(client);
        meurc.faucet();
        meurc.approve(address(market), type(uint256).max);
        vm.stopPrank();

        vm.warp(F.NOW + 60);
    }

    function _proof() internal pure returns (JobMarket.OwnershipProof memory) {
        return JobMarket.OwnershipProof({timestamp: F.NOW, a: F.a(), b: F.b(), c: F.c()});
    }

    function _post(JobMarket target, uint8 category, uint256 vehicleCommitment) internal returns (uint256) {
        return target.postJob(category, vehicleCommitment, DESCRIPTION_HASH, DESCRIPTION_CID, PUBLIC_SUMMARY, _proof());
    }

    function _postAsClient() internal returns (uint256 jobId) {
        vm.prank(client);
        jobId = _post(market, F.CATEGORY, F.VEHICLE_COMMITMENT);
    }

    function test_DemoPriceListPerCategory() public view {
        assertEq(market.categoryPrice(0), 100 * 10 ** 6); // osobni automobil
        assertEq(market.categoryPrice(1), 80 * 10 ** 6); // teretno vozilo
        assertEq(market.categoryPrice(2), 200 * 10 ** 6); // motocikl
        assertEq(market.categoryPrice(7), 300 * 10 ** 6); // brodica
        assertEq(market.categoryPrice(13), 300 * 10 ** 6); // plovilo u gradnji
        assertEq(market.categoryPrice(14), 0);
    }

    function test_PostJobLocksExactCategoryPriceInEscrowAndOpens() public {
        uint256 balanceBefore = meurc.balanceOf(client);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobPosted(
            1, client, F.CATEGORY, CAR_PRICE, F.VEHICLE_COMMITMENT, DESCRIPTION_HASH, DESCRIPTION_CID, PUBLIC_SUMMARY
        );
        uint256 jobId = _postAsClient();

        assertEq(jobId, 1);
        assertEq(meurc.balanceOf(client), balanceBefore - CAR_PRICE);
        assertEq(meurc.balanceOf(address(market)), CAR_PRICE);

        JobMarket.Job memory job = market.getJob(jobId);
        assertEq(job.client, client);
        assertEq(job.category, F.CATEGORY);
        assertEq(uint8(job.status), uint8(JobMarket.JobStatus.Open));
        assertEq(job.price, CAR_PRICE);
        assertEq(job.vehicleCommitment, F.VEHICLE_COMMITMENT);
        assertEq(job.descriptionHash, DESCRIPTION_HASH);
        assertEq(job.descriptionCid, DESCRIPTION_CID);
        assertEq(job.publicSummary, PUBLIC_SUMMARY);
    }

    function test_RevertWhen_SenderIsNotCredentialWallet() public {
        vm.prank(stranger);
        vm.expectRevert(JobMarket.InvalidOwnershipProof.selector);
        _post(market, F.CATEGORY, F.VEHICLE_COMMITMENT);
    }

    function test_RevertWhen_CategoryDiffersFromCredential() public {
        vm.prank(client);
        vm.expectRevert(JobMarket.InvalidOwnershipProof.selector);
        _post(market, 7, F.VEHICLE_COMMITMENT);
    }

    function test_RevertWhen_VehicleCommitmentDiffersFromProof() public {
        vm.prank(client);
        vm.expectRevert(JobMarket.InvalidOwnershipProof.selector);
        _post(market, F.CATEGORY, F.VEHICLE_COMMITMENT + 1);
    }

    function test_RevertWhen_ProofUsesAnotherRegistryKey() public {
        JobMarket otherRegistry = new JobMarket(meurc, verifier, F.REGISTRY_AX + 1, F.REGISTRY_AY, superAdmin);
        vm.startPrank(client);
        meurc.approve(address(otherRegistry), type(uint256).max);
        vm.expectRevert(JobMarket.InvalidOwnershipProof.selector);
        _post(otherRegistry, F.CATEGORY, F.VEHICLE_COMMITMENT);
        vm.stopPrank();
    }

    function test_RevertWhen_ProofTimestampIsOlderThanOneHour() public {
        // The circuit proves expiry > timestamp, so a stale timestamp could hide an expired Credential.
        vm.warp(F.NOW + 1 hours);
        vm.prank(client);
        vm.expectRevert(JobMarket.StaleOwnershipProof.selector);
        _post(market, F.CATEGORY, F.VEHICLE_COMMITMENT);
    }

    function test_RevertWhen_ProofIsRelabelledWithAnotherTimestamp() public {
        // A stale proof cannot be refreshed by swapping its `now` public input.
        JobMarket.OwnershipProof memory proof = _proof();
        proof.timestamp = F.NOW + 30;
        vm.prank(client);
        vm.expectRevert(JobMarket.InvalidOwnershipProof.selector);
        market.postJob(F.CATEGORY, F.VEHICLE_COMMITMENT, DESCRIPTION_HASH, DESCRIPTION_CID, PUBLIC_SUMMARY, proof);
    }

    function test_RevertWhen_ProofTimestampIsInTheFuture() public {
        vm.warp(F.NOW - 1);
        vm.prank(client);
        vm.expectRevert(JobMarket.StaleOwnershipProof.selector);
        _post(market, F.CATEGORY, F.VEHICLE_COMMITMENT);
    }

    function test_RevertWhen_CategoryHasNoPrice() public {
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.UnpricedCategory.selector, uint8(14)));
        _post(market, 14, F.VEHICLE_COMMITMENT);
    }

    function test_CancelJobRefundsFullPriceWithoutFee() public {
        uint256 jobId = _postAsClient();
        uint256 balanceBefore = meurc.balanceOf(client);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobCancelled(jobId, client, CAR_PRICE);
        vm.prank(client);
        market.cancelJob(jobId);

        assertEq(meurc.balanceOf(client), balanceBefore + CAR_PRICE);
        assertEq(meurc.balanceOf(address(market)), 0);
        assertEq(uint8(market.getJob(jobId).status), uint8(JobMarket.JobStatus.Cancelled));
    }

    function test_RevertWhen_NonClientCancels() public {
        uint256 jobId = _postAsClient();
        vm.prank(stranger);
        vm.expectRevert(JobMarket.NotJobClient.selector);
        market.cancelJob(jobId);
    }

    function test_RevertWhen_CancellingJobThatIsNotOpen() public {
        uint256 jobId = _postAsClient();
        vm.startPrank(client);
        market.cancelJob(jobId);
        vm.expectRevert(JobMarket.JobNotOpen.selector);
        market.cancelJob(jobId);
        vm.stopPrank();
    }

    function test_OnlySuperAdminSetsCategoryPrice() public {
        bytes32 role = market.SUPER_ADMIN();
        assertTrue(market.hasRole(role, superAdmin));

        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, role)
        );
        market.setCategoryPrice(0, 1);

        vm.prank(superAdmin);
        market.setCategoryPrice(0, 120 * 10 ** 6);
        assertEq(market.categoryPrice(0), 120 * 10 ** 6);
    }
}
