// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {MockEURC} from "../src/MockEURC.sol";
import {JobMarket, IOwnershipCredentialVerifier} from "../src/JobMarket.sol";
import {OwnershipCredentialVerifier} from "../src/OwnershipCredentialVerifier.sol";
import {AssessorRegistry, IAssessorCredentialVerifier} from "../src/AssessorRegistry.sol";
import {AssessorCredentialVerifier} from "../src/AssessorCredentialVerifier.sol";
import {Hashes} from "@openzeppelin/contracts/utils/cryptography/Hashes.sol";
import {OwnershipProofFixture as F} from "./fixtures/OwnershipProofFixture.sol";
import {AssessorProofFixture as A} from "./fixtures/AssessorProofFixture.sol";

contract JobMarketTest is Test {
    MockEURC internal meurc;
    IOwnershipCredentialVerifier internal verifier;
    JobMarket internal market;
    AssessorRegistry internal registry;

    address internal superAdmin = makeAddr("superAdmin");
    address internal client = F.WALLET;
    address internal stranger = makeAddr("stranger");
    address internal matcher = makeAddr("matcher");
    address internal assessor = A.WALLET;

    bytes32 internal constant DESCRIPTION_HASH = keccak256("encrypted description");
    string internal constant DESCRIPTION_CID = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
    string internal constant PUBLIC_SUMMARY = "Sudar na raskrizju, prednji dio";
    uint256 internal constant CAR_PRICE = 100 * 10 ** 6;

    function setUp() public {
        meurc = new MockEURC();
        verifier = IOwnershipCredentialVerifier(address(new OwnershipCredentialVerifier()));
        registry = new AssessorRegistry(
            IAssessorCredentialVerifier(address(new AssessorCredentialVerifier())), A.ISSUER_AX, A.ISSUER_AY, superAdmin
        );
        market = new JobMarket(meurc, verifier, registry, F.REGISTRY_AX, F.REGISTRY_AY, superAdmin);
        vm.startPrank(superAdmin);
        market.grantRole(market.MATCHER(), matcher);
        registry.grantRole(registry.JOB_MARKET(), address(market));
        vm.stopPrank();

        vm.startPrank(client);
        meurc.faucet();
        meurc.approve(address(market), type(uint256).max);
        vm.stopPrank();

        vm.warp(F.NOW + 60);
        _registerAssessor();
    }

    function _registerAssessor() internal {
        vm.prank(assessor);
        registry.register(
            AssessorRegistry.AssessorProof({
                nullifier: A.NULLIFIER,
                name: A.NAME_FIELD,
                categories: A.CATEGORIES,
                expiry: A.EXPIRY,
                timestamp: A.NOW,
                a: A.a(),
                b: A.b(),
                c: A.c()
            })
        );
    }

    /// @dev Same leaf as `@openzeppelin/merkle-tree` StandardMerkleTree over ["uint256", "address"].
    function _leaf(uint256 jobId, address account) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(jobId, account))));
    }

    /// @dev Two-leaf invite list {assessor, other}: root and the proof for `assessor`.
    function _invite(uint256 jobId, address other) internal pure returns (bytes32 root, bytes32[] memory proof) {
        bytes32 otherLeaf = _leaf(jobId, other);
        root = Hashes.commutativeKeccak256(_leaf(jobId, A.WALLET), otherLeaf);
        proof = new bytes32[](1);
        proof[0] = otherLeaf;
    }

    function _publishInvite(uint256 jobId) internal returns (bytes32[] memory proof) {
        bytes32 root;
        (root, proof) = _invite(jobId, stranger);
        vm.prank(matcher);
        market.publishWave(jobId, root, false);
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
        JobMarket otherRegistry = new JobMarket(meurc, verifier, registry, F.REGISTRY_AX + 1, F.REGISTRY_AY, superAdmin);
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

    function test_InvitedEligibleAssessorAcceptsJob() public {
        uint256 jobId = _postAsClient();
        bytes32[] memory proof = _publishInvite(jobId);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobAccepted(jobId, assessor);
        vm.prank(assessor);
        market.acceptJob(jobId, proof);

        JobMarket.Job memory job = market.getJob(jobId);
        assertEq(uint8(job.status), uint8(JobMarket.JobStatus.Assigned));
        assertEq(job.assessor, assessor);
    }

    function test_PostJobSetsAcceptDeadlineFiveMinutesOut() public {
        uint256 jobId = _postAsClient();
        assertEq(market.getJob(jobId).acceptDeadline, block.timestamp + 5 minutes);
    }

    function test_RevertWhen_SecondAcceptRacesTheFirst() public {
        uint256 jobId = _postAsClient();
        bytes32[] memory proof = _publishInvite(jobId);
        vm.startPrank(assessor);
        market.acceptJob(jobId, proof);
        vm.expectRevert(JobMarket.JobNotOpen.selector);
        market.acceptJob(jobId, proof);
        vm.stopPrank();
    }

    function test_RevertWhen_AnotherInvitedAssessorAcceptsSecond() public {
        uint256 jobId = _postAsClient();
        address rival = makeAddr("rival");
        (bytes32 root, bytes32[] memory proof) = _invite(jobId, rival);
        vm.prank(matcher);
        market.publishWave(jobId, root, false);
        // The rival is invited and eligible too: it loses only the race.
        vm.mockCall(address(registry), abi.encodeCall(registry.isEligible, (rival, F.CATEGORY)), abi.encode(true));
        bytes32[] memory rivalProof = new bytes32[](1);
        rivalProof[0] = _leaf(jobId, assessor);

        vm.prank(assessor);
        market.acceptJob(jobId, proof);
        vm.expectRevert(JobMarket.JobNotOpen.selector);
        vm.prank(rival);
        market.acceptJob(jobId, rivalProof);
        assertEq(market.getJob(jobId).assessor, assessor);
    }

    function test_RevertWhen_EligibleAssessorIsNotInvited() public {
        uint256 jobId = _postAsClient();
        bytes32[] memory staleProof = _publishInvite(jobId);
        // Next wave invites someone else only: the previous wave's proof no longer verifies.
        vm.prank(matcher);
        market.publishWave(jobId, _leaf(jobId, stranger), false);

        vm.prank(assessor);
        vm.expectRevert(JobMarket.NotInvited.selector);
        market.acceptJob(jobId, staleProof);
    }

    function test_RevertWhen_AcceptingBeforeAnyWave() public {
        uint256 jobId = _postAsClient();
        vm.prank(assessor);
        vm.expectRevert(JobMarket.NotInvited.selector);
        market.acceptJob(jobId, new bytes32[](0));
    }

    function test_RevertWhen_InvitedAccountIsNotARegisteredAssessor() public {
        uint256 jobId = _postAsClient();
        vm.prank(matcher);
        market.publishWave(jobId, bytes32(0), true);
        vm.prank(stranger);
        vm.expectRevert(JobMarket.NotEligibleAssessor.selector);
        market.acceptJob(jobId, new bytes32[](0));
    }

    function test_RevertWhen_InvitedAssessorWasRevoked() public {
        uint256 jobId = _postAsClient();
        bytes32[] memory proof = _publishInvite(jobId);
        vm.prank(superAdmin);
        registry.revokeAssessor(assessor, "Licenca oduzeta");
        vm.prank(assessor);
        vm.expectRevert(JobMarket.NotEligibleAssessor.selector);
        market.acceptJob(jobId, proof);
    }

    function test_OpenToAllLetsAnyEligibleAssessorAcceptWithoutProof() public {
        uint256 jobId = _postAsClient();
        vm.expectEmit(true, false, false, true, address(market));
        emit JobMarket.WavePublished(jobId, bytes32(0), true);
        vm.prank(matcher);
        market.publishWave(jobId, bytes32(0), true);

        vm.prank(assessor);
        market.acceptJob(jobId, new bytes32[](0));
        assertEq(market.getJob(jobId).assessor, assessor);
    }

    function test_RevertWhen_AcceptingAfterDeadline() public {
        uint256 jobId = _postAsClient();
        bytes32[] memory proof = _publishInvite(jobId);
        vm.warp(market.getJob(jobId).acceptDeadline);
        vm.prank(assessor);
        vm.expectRevert(JobMarket.AcceptWindowClosed.selector);
        market.acceptJob(jobId, proof);
    }

    function test_OnlyMatcherPublishesWave() public {
        uint256 jobId = _postAsClient();
        bytes32 role = market.MATCHER();
        vm.prank(superAdmin);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, superAdmin, role)
        );
        market.publishWave(jobId, bytes32(uint256(1)), false);
    }

    function test_RevertWhen_PublishingWaveForJobThatIsNotOpen() public {
        uint256 jobId = _postAsClient();
        vm.prank(client);
        market.cancelJob(jobId);
        vm.prank(matcher);
        vm.expectRevert(JobMarket.JobNotOpen.selector);
        market.publishWave(jobId, bytes32(uint256(1)), false);
    }

    function test_RevertWhen_ExpiringBeforeDeadline() public {
        uint256 jobId = _postAsClient();
        vm.warp(market.getJob(jobId).acceptDeadline - 1);
        vm.prank(stranger);
        vm.expectRevert(JobMarket.AcceptWindowOpen.selector);
        market.expireJob(jobId);
    }

    function test_AnyoneExpiresJobAfterDeadlineWithFullRefund() public {
        uint256 jobId = _postAsClient();
        uint256 balanceBefore = meurc.balanceOf(client);
        vm.warp(market.getJob(jobId).acceptDeadline);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobExpired(jobId, client, CAR_PRICE);
        vm.prank(stranger);
        market.expireJob(jobId);

        assertEq(meurc.balanceOf(client), balanceBefore + CAR_PRICE);
        assertEq(meurc.balanceOf(address(market)), 0);
        assertEq(uint8(market.getJob(jobId).status), uint8(JobMarket.JobStatus.Expired));
    }

    function test_RevertWhen_ExpiringAssignedJob() public {
        uint256 jobId = _postAsClient();
        bytes32[] memory proof = _publishInvite(jobId);
        vm.prank(assessor);
        market.acceptJob(jobId, proof);
        vm.warp(market.getJob(jobId).acceptDeadline);
        vm.expectRevert(JobMarket.JobNotOpen.selector);
        market.expireJob(jobId);
    }

    function test_RevertWhen_CancellingAssignedJob() public {
        uint256 jobId = _postAsClient();
        bytes32[] memory proof = _publishInvite(jobId);
        vm.prank(assessor);
        market.acceptJob(jobId, proof);
        vm.prank(client);
        vm.expectRevert(JobMarket.JobNotOpen.selector);
        market.cancelJob(jobId);
    }
}
