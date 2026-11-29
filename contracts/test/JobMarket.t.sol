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
    address internal treasury = makeAddr("treasury");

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
        market = new JobMarket(meurc, verifier, registry, F.REGISTRY_AX, F.REGISTRY_AY, superAdmin, treasury);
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
        JobMarket otherRegistry = new JobMarket(meurc, verifier, registry, F.REGISTRY_AX + 1, F.REGISTRY_AY, superAdmin, treasury);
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

    bytes32 internal constant REPORT_HASH = keccak256("encrypted Assessment Report");
    string internal constant REPORT_CID = "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku";

    function _assignedJob() internal returns (uint256 jobId) {
        jobId = _postAsClient();
        bytes32[] memory proof = _publishInvite(jobId);
        vm.prank(assessor);
        market.acceptJob(jobId, proof);
    }

    function test_FeeConfigAndWindows() public view {
        assertEq(market.feeBps(), 1000);
        assertEq(market.treasury(), treasury);
        assertEq(market.waveWindow(), 1 minutes);
        assertEq(market.acceptWindow(), 5 minutes);
        assertEq(market.reportWindow(), 3 minutes);
        assertEq(market.autoReleaseWindow(), 2 minutes);
        assertEq(market.MIN_WINDOW(), 1 minutes);
        assertEq(market.MAX_WINDOW(), 30 days);
    }

    function test_AcceptJobSetsReportDeadline() public {
        uint256 jobId = _assignedJob();
        assertEq(market.getJob(jobId).reportDeadline, block.timestamp + 3 minutes);
    }

    function test_AssessorSubmitsReportBeforeDeadline() public {
        uint256 jobId = _assignedJob();
        vm.warp(market.getJob(jobId).reportDeadline - 1);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.ReportSubmitted(jobId, assessor, REPORT_HASH, REPORT_CID);
        vm.prank(assessor);
        market.submitReport(jobId, REPORT_HASH, REPORT_CID);

        JobMarket.Job memory job = market.getJob(jobId);
        assertEq(uint8(job.status), uint8(JobMarket.JobStatus.ReportSubmitted));
        assertEq(job.reportHash, REPORT_HASH);
        assertEq(job.reportCid, REPORT_CID);
        assertEq(job.reportSubmittedAt, block.timestamp);
    }

    function test_RevertWhen_NonAssessorSubmitsReport() public {
        uint256 jobId = _assignedJob();
        vm.prank(client);
        vm.expectRevert(JobMarket.NotJobAssessor.selector);
        market.submitReport(jobId, REPORT_HASH, REPORT_CID);
    }

    function test_RevertWhen_SubmittingReportForJobThatIsNotAssigned() public {
        uint256 jobId = _assignedJob();
        vm.startPrank(assessor);
        market.submitReport(jobId, REPORT_HASH, REPORT_CID);
        vm.expectRevert(JobMarket.JobNotAssigned.selector);
        market.submitReport(jobId, REPORT_HASH, REPORT_CID);
        vm.stopPrank();
    }

    function test_RevertWhen_SubmittingReportAtDeadline() public {
        uint256 jobId = _assignedJob();
        vm.warp(market.getJob(jobId).reportDeadline);
        vm.prank(assessor);
        vm.expectRevert(JobMarket.ReportWindowClosed.selector);
        market.submitReport(jobId, REPORT_HASH, REPORT_CID);
    }

    uint256 internal constant CAR_FEE = 10 * 10 ** 6;

    function _reportedJob() internal returns (uint256 jobId) {
        jobId = _assignedJob();
        vm.prank(assessor);
        market.submitReport(jobId, REPORT_HASH, REPORT_CID);
    }

    function _assertPaidOut(uint256 jobId, uint256 assessorAmount, uint256 fee, uint256 clientAmount, uint256 clientBefore)
        internal
        view
    {
        assertEq(meurc.balanceOf(assessor), assessorAmount);
        assertEq(meurc.balanceOf(treasury), fee);
        assertEq(meurc.balanceOf(client), clientBefore + clientAmount);
        assertEq(meurc.balanceOf(address(market)), 0);
        assertEq(uint8(market.getJob(jobId).status), uint8(JobMarket.JobStatus.Completed));
    }

    function test_ClientConfirmsJobPaying90PercentToAssessorAnd10PercentFee() public {
        uint256 jobId = _reportedJob();
        uint256 clientBefore = meurc.balanceOf(client);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobCompleted(jobId, assessor, 90 * 10 ** 6, CAR_FEE, 0);
        vm.prank(client);
        market.confirmJob(jobId);

        _assertPaidOut(jobId, 90 * 10 ** 6, CAR_FEE, 0, clientBefore);
        assertEq(registry.getAssessor(assessor).completedJobs, 1);
    }

    function test_RevertWhen_NonClientConfirmsJob() public {
        uint256 jobId = _reportedJob();
        vm.prank(assessor);
        vm.expectRevert(JobMarket.NotJobClient.selector);
        market.confirmJob(jobId);
    }

    function test_RevertWhen_ConfirmingJobWithoutReport() public {
        uint256 jobId = _assignedJob();
        vm.prank(client);
        vm.expectRevert(JobMarket.ReportNotSubmitted.selector);
        market.confirmJob(jobId);
    }

    function test_AssessorClaimsAutoReleaseAfterWindow() public {
        uint256 jobId = _reportedJob();
        uint256 clientBefore = meurc.balanceOf(client);
        vm.warp(market.getJob(jobId).reportSubmittedAt + 2 minutes);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobCompleted(jobId, assessor, 90 * 10 ** 6, CAR_FEE, 0);
        vm.prank(assessor);
        market.claimAutoRelease(jobId);

        _assertPaidOut(jobId, 90 * 10 ** 6, CAR_FEE, 0, clientBefore);
        assertEq(registry.getAssessor(assessor).completedJobs, 1);
    }

    function test_RevertWhen_ClaimingAutoReleaseBeforeWindow() public {
        uint256 jobId = _reportedJob();
        vm.warp(market.getJob(jobId).reportSubmittedAt + 2 minutes - 1);
        vm.prank(assessor);
        vm.expectRevert(JobMarket.AutoReleaseWindowOpen.selector);
        market.claimAutoRelease(jobId);
    }

    function test_RevertWhen_NonAssessorClaimsAutoRelease() public {
        uint256 jobId = _reportedJob();
        vm.warp(block.timestamp + 2 minutes);
        vm.prank(client);
        vm.expectRevert(JobMarket.NotJobAssessor.selector);
        market.claimAutoRelease(jobId);
    }

    function test_RevertWhen_ClaimingAutoReleaseAfterConfirm() public {
        uint256 jobId = _reportedJob();
        vm.prank(client);
        market.confirmJob(jobId);
        vm.warp(block.timestamp + 2 minutes);
        vm.prank(assessor);
        vm.expectRevert(JobMarket.ReportNotSubmitted.selector);
        market.claimAutoRelease(jobId);
    }

    function _disputedJob() internal returns (uint256 jobId) {
        jobId = _reportedJob();
        vm.prank(client);
        market.openDispute(jobId);
    }

    function test_ClientOpensDisputeWithinWindow() public {
        uint256 jobId = _reportedJob();
        vm.warp(market.getJob(jobId).reportSubmittedAt + 2 minutes - 1);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.DisputeOpened(jobId, client);
        vm.prank(client);
        market.openDispute(jobId);

        assertEq(uint8(market.getJob(jobId).status), uint8(JobMarket.JobStatus.Disputed));
        assertEq(registry.getAssessor(assessor).disputedJobs, 1);
        assertEq(meurc.balanceOf(address(market)), CAR_PRICE);
    }

    function test_RevertWhen_OpeningDisputeAfterWindow() public {
        uint256 jobId = _reportedJob();
        vm.warp(market.getJob(jobId).reportSubmittedAt + 2 minutes);
        vm.prank(client);
        vm.expectRevert(JobMarket.AutoReleaseWindowClosed.selector);
        market.openDispute(jobId);
    }

    function test_RevertWhen_NonClientOpensDispute() public {
        uint256 jobId = _reportedJob();
        vm.prank(assessor);
        vm.expectRevert(JobMarket.NotJobClient.selector);
        market.openDispute(jobId);
    }

    function test_RevertWhen_OpeningDisputeWithoutReport() public {
        uint256 jobId = _assignedJob();
        vm.prank(client);
        vm.expectRevert(JobMarket.ReportNotSubmitted.selector);
        market.openDispute(jobId);
    }

    function test_RevertWhen_DisputedJobIsConfirmedOrAutoReleased() public {
        uint256 jobId = _disputedJob();
        vm.prank(client);
        vm.expectRevert(JobMarket.ReportNotSubmitted.selector);
        market.confirmJob(jobId);
        vm.warp(block.timestamp + 2 minutes);
        vm.prank(assessor);
        vm.expectRevert(JobMarket.ReportNotSubmitted.selector);
        market.claimAutoRelease(jobId);
    }

    function _resolve(uint256 jobId, uint16 assessorBps) internal {
        vm.prank(superAdmin);
        market.resolveDispute(jobId, assessorBps);
    }

    function test_ResolveDisputeFullyForAssessor() public {
        uint256 jobId = _disputedJob();
        uint256 clientBefore = meurc.balanceOf(client);
        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobCompleted(jobId, assessor, 90 * 10 ** 6, CAR_FEE, 0);
        _resolve(jobId, 10_000);
        _assertPaidOut(jobId, 90 * 10 ** 6, CAR_FEE, 0, clientBefore);
        // Resolution does not add to completedJobs; the dispute is already counted.
        assertEq(registry.getAssessor(assessor).completedJobs, 0);
        assertEq(registry.getAssessor(assessor).disputedJobs, 1);
    }

    function test_ResolveDisputeFullyForClientWithoutFee() public {
        uint256 jobId = _disputedJob();
        uint256 clientBefore = meurc.balanceOf(client);
        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobCompleted(jobId, assessor, 0, 0, CAR_PRICE);
        _resolve(jobId, 0);
        _assertPaidOut(jobId, 0, 0, CAR_PRICE, clientBefore);
    }

    function test_ResolveDisputeOddBpsLeavesNoDustInContract() public {
        // Price 100.000001 mEURC at 33.33%: share 33.330000 (floored), fee 3.333000, Client gets 66.670001.
        vm.prank(superAdmin);
        market.setCategoryPrice(F.CATEGORY, 100_000_001);
        uint256 jobId = _disputedJob();
        uint256 clientBefore = meurc.balanceOf(client);
        _resolve(jobId, 3333);
        _assertPaidOut(jobId, 29_997_000, 3_333_000, 66_670_001, clientBefore);
    }

    function test_RevertWhen_ResolvingDisputeAbove10000Bps() public {
        uint256 jobId = _disputedJob();
        vm.prank(superAdmin);
        vm.expectRevert(JobMarket.InvalidAssessorBps.selector);
        market.resolveDispute(jobId, 10_001);
    }

    function test_RevertWhen_NonSuperAdminResolvesDispute() public {
        uint256 jobId = _disputedJob();
        bytes32 role = market.SUPER_ADMIN();
        vm.prank(client);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, client, role));
        market.resolveDispute(jobId, 0);
    }

    function test_RevertWhen_ResolvingJobThatIsNotDisputed() public {
        uint256 jobId = _reportedJob();
        vm.prank(superAdmin);
        vm.expectRevert(JobMarket.JobNotDisputed.selector);
        market.resolveDispute(jobId, 5000);
    }

    function test_RevertWhen_ReclaimingBeforeReportDeadline() public {
        uint256 jobId = _assignedJob();
        vm.warp(market.getJob(jobId).reportDeadline - 1);
        vm.prank(client);
        vm.expectRevert(JobMarket.ReportWindowOpen.selector);
        market.reclaimMissed(jobId, false);
    }

    function test_RevertWhen_NonClientReclaims() public {
        uint256 jobId = _assignedJob();
        vm.warp(market.getJob(jobId).reportDeadline);
        vm.prank(assessor);
        vm.expectRevert(JobMarket.NotJobClient.selector);
        market.reclaimMissed(jobId, false);
    }

    function test_RevertWhen_ReclaimingAfterReportWasSubmitted() public {
        uint256 jobId = _reportedJob();
        vm.warp(market.getJob(jobId).reportDeadline);
        vm.prank(client);
        vm.expectRevert(JobMarket.JobNotAssigned.selector);
        market.reclaimMissed(jobId, false);
    }

    function test_ReclaimMissedRefundsFullPriceAndCancels() public {
        uint256 jobId = _assignedJob();
        uint256 clientBefore = meurc.balanceOf(client);
        vm.warp(market.getJob(jobId).reportDeadline);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobCancelled(jobId, client, CAR_PRICE);
        vm.prank(client);
        market.reclaimMissed(jobId, false);

        assertEq(meurc.balanceOf(client), clientBefore + CAR_PRICE);
        assertEq(meurc.balanceOf(address(market)), 0);
        assertEq(uint8(market.getJob(jobId).status), uint8(JobMarket.JobStatus.Cancelled));
        assertEq(registry.getAssessor(assessor).missedJobs, 1);
    }

    function test_ReclaimMissedReopensJobForANewWaveAndAccept() public {
        uint256 jobId = _assignedJob();
        vm.warp(market.getJob(jobId).reportDeadline);

        vm.expectEmit(true, true, false, true, address(market));
        emit JobMarket.JobReopened(jobId, assessor, block.timestamp + 5 minutes);
        vm.prank(client);
        market.reclaimMissed(jobId, true);

        JobMarket.Job memory job = market.getJob(jobId);
        assertEq(uint8(job.status), uint8(JobMarket.JobStatus.Open));
        assertEq(job.assessor, address(0));
        assertEq(job.inviteRoot, bytes32(0));
        assertFalse(job.openToAll);
        assertEq(job.acceptDeadline, block.timestamp + 5 minutes);
        assertEq(meurc.balanceOf(address(market)), CAR_PRICE);
        assertEq(registry.getAssessor(assessor).missedJobs, 1);

        bytes32[] memory proof = _publishInvite(jobId);
        vm.prank(assessor);
        market.acceptJob(jobId, proof);
        job = market.getJob(jobId);
        assertEq(uint8(job.status), uint8(JobMarket.JobStatus.Assigned));
        assertEq(job.reportDeadline, block.timestamp + 3 minutes);
    }

    function test_RevertWhen_ConstructorTreasuryIsZero() public {
        vm.expectRevert(JobMarket.ZeroTreasuryAddress.selector);
        new JobMarket(meurc, verifier, registry, F.REGISTRY_AX, F.REGISTRY_AY, superAdmin, address(0));
    }

    function test_OnlySuperAdminSetsFee() public {
        bytes32 role = market.SUPER_ADMIN();
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, role)
        );
        market.setFee(500, makeAddr("newTreasury"));
    }

    function test_RevertWhen_FeeExceedsMaxFeeBps() public {
        assertEq(market.MAX_FEE_BPS(), 2000);
        vm.prank(superAdmin);
        vm.expectRevert(JobMarket.InvalidFeeBps.selector);
        market.setFee(2001, treasury);
    }

    function test_RevertWhen_SetFeeWithZeroTreasury() public {
        vm.prank(superAdmin);
        vm.expectRevert(JobMarket.ZeroTreasuryAddress.selector);
        market.setFee(1000, address(0));
    }

    function test_SuperAdminUpdatesFeeAndTreasuryForSubsequentPayouts() public {
        address newTreasury = makeAddr("newTreasury");

        vm.expectEmit(false, false, false, true, address(market));
        emit JobMarket.FeeUpdated(500, newTreasury);
        vm.prank(superAdmin);
        market.setFee(500, newTreasury);

        assertEq(market.feeBps(), 500);
        assertEq(market.treasury(), newTreasury);

        uint256 jobId = _reportedJob();
        uint256 assessorBefore = meurc.balanceOf(assessor);
        vm.prank(client);
        market.confirmJob(jobId);

        assertEq(meurc.balanceOf(assessor), assessorBefore + 95 * 10 ** 6);
        assertEq(meurc.balanceOf(newTreasury), 5 * 10 ** 6);
        assertEq(meurc.balanceOf(treasury), 0);

        // Boundary fees: 0% and 20% both succeed.
        vm.startPrank(superAdmin);
        market.setFee(0, newTreasury);
        assertEq(market.feeBps(), 0);
        market.setFee(2000, newTreasury);
        assertEq(market.feeBps(), 2000);
        vm.stopPrank();
    }

    function test_OnlySuperAdminSetsWindows() public {
        bytes32 role = market.SUPER_ADMIN();
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, role)
        );
        market.setWindows(15 minutes, 24 hours, 5 days, 72 hours);
    }

    function test_RevertWhen_AnyWindowIsOutOfBounds() public {
        vm.startPrank(superAdmin);

        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(59, 5 minutes, 3 minutes, 2 minutes);
        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(30 days + 1, 5 minutes, 3 minutes, 2 minutes);

        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(1 minutes, 59, 3 minutes, 2 minutes);
        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(1 minutes, 30 days + 1, 3 minutes, 2 minutes);

        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(1 minutes, 5 minutes, 59, 2 minutes);
        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(1 minutes, 5 minutes, 30 days + 1, 2 minutes);

        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(1 minutes, 5 minutes, 3 minutes, 59);
        vm.expectRevert(JobMarket.InvalidWindow.selector);
        market.setWindows(1 minutes, 5 minutes, 3 minutes, 30 days + 1);

        // Exact min and max boundaries succeed.
        market.setWindows(1 minutes, 1 minutes, 1 minutes, 1 minutes);
        market.setWindows(30 days, 30 days, 30 days, 30 days);
        vm.stopPrank();
    }

    function test_SuperAdminUpdatesWindowsAppliedToNewJobsAndLifecycle() public {
        vm.expectEmit(false, false, false, true, address(market));
        emit JobMarket.WindowsUpdated(15 minutes, 24 hours, 5 days, 72 hours);
        vm.prank(superAdmin);
        market.setWindows(15 minutes, 24 hours, 5 days, 72 hours);

        assertEq(market.waveWindow(), 15 minutes);
        assertEq(market.acceptWindow(), 24 hours);
        assertEq(market.reportWindow(), 5 days);
        assertEq(market.autoReleaseWindow(), 72 hours);

        // postJob uses updated acceptWindow.
        uint256 jobId = _postAsClient();
        assertEq(market.getJob(jobId).acceptDeadline, block.timestamp + 24 hours);

        // acceptJob uses updated reportWindow.
        bytes32[] memory proof = _publishInvite(jobId);
        vm.prank(assessor);
        market.acceptJob(jobId, proof);
        assertEq(market.getJob(jobId).reportDeadline, block.timestamp + 5 days);

        // reclaimMissed(reopen = true) uses updated acceptWindow.
        vm.warp(market.getJob(jobId).reportDeadline);
        vm.prank(client);
        market.reclaimMissed(jobId, true);
        assertEq(market.getJob(jobId).acceptDeadline, block.timestamp + 24 hours);

        // Re-accept and submit report; openDispute & claimAutoRelease use updated autoReleaseWindow.
        proof = _publishInvite(jobId);
        vm.prank(assessor);
        market.acceptJob(jobId, proof);
        vm.prank(assessor);
        market.submitReport(jobId, REPORT_HASH, REPORT_CID);
        uint256 submittedAt = market.getJob(jobId).reportSubmittedAt;

        vm.warp(submittedAt + 72 hours - 1);
        vm.prank(assessor);
        vm.expectRevert(JobMarket.AutoReleaseWindowOpen.selector);
        market.claimAutoRelease(jobId);

        vm.warp(submittedAt + 72 hours);
        vm.prank(client);
        vm.expectRevert(JobMarket.AutoReleaseWindowClosed.selector);
        market.openDispute(jobId);

        vm.prank(assessor);
        market.claimAutoRelease(jobId);
        assertEq(uint8(market.getJob(jobId).status), uint8(JobMarket.JobStatus.Completed));
    }

    uint256 internal constant BN254_SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;

    function test_RevertWhen_ConstructorRegistryKeyIsInvalid() public {
        vm.expectRevert(JobMarket.InvalidRegistryPublicKey.selector);
        new JobMarket(meurc, verifier, registry, 0, 0, superAdmin, treasury);

        vm.expectRevert(JobMarket.InvalidRegistryPublicKey.selector);
        new JobMarket(meurc, verifier, registry, BN254_SCALAR_FIELD, 1, superAdmin, treasury);

        vm.expectRevert(JobMarket.InvalidRegistryPublicKey.selector);
        new JobMarket(meurc, verifier, registry, 1, BN254_SCALAR_FIELD, superAdmin, treasury);
    }

    function test_OnlySuperAdminRotatesRegistryPublicKey() public {
        bytes32 role = market.SUPER_ADMIN();
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, role)
        );
        market.setRegistryPublicKey(1, 2);
    }

    function test_RevertWhen_RegistryPublicKeyIsInvalid() public {
        assertEq(market.SNARK_SCALAR_FIELD(), BN254_SCALAR_FIELD);
        vm.startPrank(superAdmin);

        vm.expectRevert(JobMarket.InvalidRegistryPublicKey.selector);
        market.setRegistryPublicKey(0, 0);

        vm.expectRevert(JobMarket.InvalidRegistryPublicKey.selector);
        market.setRegistryPublicKey(BN254_SCALAR_FIELD, 1);

        vm.expectRevert(JobMarket.InvalidRegistryPublicKey.selector);
        market.setRegistryPublicKey(1, BN254_SCALAR_FIELD);

        // Single-zero and max-in-field boundary points are valid field coordinates.
        market.setRegistryPublicKey(BN254_SCALAR_FIELD - 1, 0);
        market.setRegistryPublicKey(0, BN254_SCALAR_FIELD - 1);
        vm.stopPrank();
    }

    function test_RotateRegistryPublicKeySwitchesAcceptedProofKey() public {
        // Start with a different Registry key: the fixture proof (signed by F.REGISTRY_AX/AY) is rejected.
        JobMarket rotated =
            new JobMarket(meurc, verifier, registry, F.REGISTRY_AX + 1, F.REGISTRY_AY, superAdmin, treasury);
        vm.prank(client);
        meurc.approve(address(rotated), type(uint256).max);

        vm.prank(client);
        vm.expectRevert(JobMarket.InvalidOwnershipProof.selector);
        _post(rotated, F.CATEGORY, F.VEHICLE_COMMITMENT);

        // Rotate to the fixture's Registry key: the proof is now accepted.
        vm.expectEmit(false, false, false, true, address(rotated));
        emit JobMarket.RegistryPublicKeyRotated(F.REGISTRY_AX, F.REGISTRY_AY);
        vm.prank(superAdmin);
        rotated.setRegistryPublicKey(F.REGISTRY_AX, F.REGISTRY_AY);
        assertEq(rotated.registryAx(), F.REGISTRY_AX);
        assertEq(rotated.registryAy(), F.REGISTRY_AY);

        vm.prank(client);
        uint256 jobId = _post(rotated, F.CATEGORY, F.VEHICLE_COMMITMENT);
        assertEq(jobId, 1);

        // Rotate away again: proofs signed by the old key are now rejected.
        vm.prank(superAdmin);
        rotated.setRegistryPublicKey(F.REGISTRY_AX + 2, F.REGISTRY_AY);

        vm.prank(client);
        vm.expectRevert(JobMarket.InvalidOwnershipProof.selector);
        _post(rotated, F.CATEGORY, F.VEHICLE_COMMITMENT);
    }

    function test_RevertWhen_SetCategoryPriceOutOfRange() public {
        assertEq(market.CATEGORY_COUNT(), 14);
        vm.prank(superAdmin);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.InvalidCategory.selector, uint8(14)));
        market.setCategoryPrice(14, 100 * 10 ** 6);
    }

    function test_OnlySuperAdminSetsCategoryPricesInBatch() public {
        bytes32 role = market.SUPER_ADMIN();
        uint8[] memory categories = new uint8[](1);
        uint256[] memory prices = new uint256[](1);
        categories[0] = 0;
        prices[0] = 150 * 10 ** 6;

        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, role)
        );
        market.setCategoryPrices(categories, prices);
    }

    function test_RevertWhen_SetCategoryPricesLengthMismatch() public {
        uint8[] memory categories = new uint8[](2);
        uint256[] memory prices = new uint256[](1);
        categories[0] = 0;
        categories[1] = 1;
        prices[0] = 150 * 10 ** 6;

        vm.prank(superAdmin);
        vm.expectRevert(JobMarket.ArrayLengthMismatch.selector);
        market.setCategoryPrices(categories, prices);
    }

    function test_RevertWhen_SetCategoryPricesContainsOutOfRangeCategory() public {
        uint8[] memory categories = new uint8[](2);
        uint256[] memory prices = new uint256[](2);
        categories[0] = 0;
        categories[1] = 14;
        prices[0] = 150 * 10 ** 6;
        prices[1] = 200 * 10 ** 6;

        vm.prank(superAdmin);
        vm.expectRevert(abi.encodeWithSelector(JobMarket.InvalidCategory.selector, uint8(14)));
        market.setCategoryPrices(categories, prices);
        // Reverted atomically: category 0 keeps its original price.
        assertEq(market.categoryPrice(0), CAR_PRICE);
    }

    function test_SuperAdminBatchUpdatesCategoryPrices() public {
        uint8[] memory categories = new uint8[](3);
        uint256[] memory prices = new uint256[](3);
        categories[0] = 0;
        categories[1] = 7;
        categories[2] = 13;
        prices[0] = 150 * 10 ** 6;
        prices[1] = 350 * 10 ** 6;
        prices[2] = 400 * 10 ** 6;

        vm.expectEmit(true, false, false, true, address(market));
        emit JobMarket.CategoryPriceSet(0, 150 * 10 ** 6);
        vm.expectEmit(true, false, false, true, address(market));
        emit JobMarket.CategoryPriceSet(7, 350 * 10 ** 6);
        vm.expectEmit(true, false, false, true, address(market));
        emit JobMarket.CategoryPriceSet(13, 400 * 10 ** 6);
        vm.prank(superAdmin);
        market.setCategoryPrices(categories, prices);

        assertEq(market.categoryPrice(0), 150 * 10 ** 6);
        assertEq(market.categoryPrice(7), 350 * 10 ** 6);
        assertEq(market.categoryPrice(13), 400 * 10 ** 6);

        uint256 jobId = _postAsClient();
        assertEq(market.getJob(jobId).price, 150 * 10 ** 6);
    }
}
