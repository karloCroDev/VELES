// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {AssessorRegistry} from "./AssessorRegistry.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/// @notice Generated Groth16 verifier for the `ownershipCredential` circuit.
interface IOwnershipCredentialVerifier {
    function verifyProof(
        uint256[2] calldata pA,
        uint256[2][2] calldata pB,
        uint256[2] calldata pC,
        uint256[6] calldata pubSignals
    ) external view returns (bool);
}

/// @title JobMarket
/// @notice Escrow and state machine for Jobs posted by Clients with a ZK proof of vehicle/vessel
///         ownership. Only commitments, hashes, CIDs and the public summary are stored on chain.
contract JobMarket is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant SUPER_ADMIN = keccak256("SUPER_ADMIN");
    /// @notice Backend Matcher wallet that publishes invite waves.
    bytes32 public constant MATCHER = keccak256("MATCHER");
    /// @notice Bounds for configurable time windows (1 min .. 30 days).
    uint256 public constant MIN_WINDOW = 1 minutes;
    uint256 public constant MAX_WINDOW = 30 days;
    /// @notice Upper bound for `feeBps` (20%).
    uint256 public constant MAX_FEE_BPS = 2000;
    /// @notice Number of asset category bit indices (0..13, matching `ASSET_CATEGORIES`).
    uint8 public constant CATEGORY_COUNT = 14;
    uint256 private constant BPS = 10_000;
    /// @notice Max age of the `timestamp` public input of an ownership proof.
    uint256 public constant PROOF_MAX_AGE = 1 hours;
    /// @notice BN254 scalar field order for BabyJubJub EdDSA public key coordinates.
    uint256 public constant SNARK_SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;

    /// @dev Full Job lifecycle from the spec.
    enum JobStatus {
        Open,
        Assigned,
        ReportSubmitted,
        Completed,
        Cancelled,
        Expired,
        Disputed
    }

    struct Job {
        address client;
        uint8 category;
        JobStatus status;
        uint256 price;
        uint256 vehicleCommitment;
        bytes32 descriptionHash;
        string descriptionCid;
        string publicSummary;
        address assessor;
        uint256 acceptDeadline;
        /// @dev StandardMerkleTree root over ["uint256", "address"] leaves (jobId, Assessor) of the latest wave.
        bytes32 inviteRoot;
        bool openToAll;
        /// @dev Set by `acceptJob`; the Assessment Report must be submitted before it.
        uint256 reportDeadline;
        /// @dev keccak256 of the encrypted Assessment Report stored on IPFS under `reportCid`.
        bytes32 reportHash;
        string reportCid;
        uint256 reportSubmittedAt;
    }

    /// @notice Groth16 proof plus the `now` public input it was generated with.
    struct OwnershipProof {
        uint256 timestamp;
        uint256[2] a;
        uint256[2][2] b;
        uint256[2] c;
    }

    IERC20 public immutable meurc;
    IOwnershipCredentialVerifier public immutable ownershipVerifier;
    AssessorRegistry public immutable assessorRegistry;

    /// @notice Platform fee withheld from every Assessor payout, in basis points.
    uint256 public feeBps = 1000;
    /// @notice Receives the platform fee.
    address public treasury;

    /// @notice Fixed assessment price in mEURC base units per asset category bit index.
    mapping(uint8 category => uint256 price) public categoryPrice;
    uint256 public jobCount;
    mapping(uint256 jobId => Job) private _jobs;

    // Appended after `_jobs` so `jobCount` stays at storage slot 4 (`test/helpers/anvil.ts`).
    /// @notice Registry EdDSA (BabyJubJub) public key that must sign ownership Credentials.
    uint256 public registryAx;
    uint256 public registryAy;
    /// @notice Time between Matcher invite waves (demo default: 1 min).
    uint256 public waveWindow = 1 minutes;
    /// @notice Time after `postJob` during which an Assessor can accept; afterwards anyone can expire the Job.
    uint256 public acceptWindow = 5 minutes;
    /// @notice Time after `acceptJob` for the Assessor to submit the Assessment Report (demo default for 48 h).
    uint256 public reportWindow = 3 minutes;
    /// @notice Time after `submitReport` for the Client to confirm or dispute; afterwards the Assessor can claim (demo default for 72 h).
    uint256 public autoReleaseWindow = 2 minutes;

    event JobPosted(
        uint256 indexed jobId,
        address indexed client,
        uint8 category,
        uint256 price,
        uint256 vehicleCommitment,
        bytes32 descriptionHash,
        string descriptionCid,
        string publicSummary
    );
    event JobCancelled(uint256 indexed jobId, address indexed client, uint256 refund);
    event WavePublished(uint256 indexed jobId, bytes32 inviteRoot, bool openToAll);
    event JobAccepted(uint256 indexed jobId, address indexed assessor);
    event JobExpired(uint256 indexed jobId, address indexed client, uint256 refund);
    event ReportSubmitted(uint256 indexed jobId, address indexed assessor, bytes32 reportHash, string reportCid);
    /// @notice Escrow released: `assessorPayout + fee + clientRefund == price`.
    event JobCompleted(
        uint256 indexed jobId, address indexed assessor, uint256 assessorPayout, uint256 fee, uint256 clientRefund
    );
    event DisputeOpened(uint256 indexed jobId, address indexed client);
    /// @notice An Assessor missed the report deadline and the Client put the Job back on the market.
    event JobReopened(uint256 indexed jobId, address indexed missedAssessor, uint256 acceptDeadline);
    event CategoryPriceSet(uint8 indexed category, uint256 price);
    event FeeUpdated(uint256 feeBps, address treasury);
    event WindowsUpdated(uint256 waveWindow, uint256 acceptWindow, uint256 reportWindow, uint256 autoReleaseWindow);
    event RegistryPublicKeyRotated(uint256 registryAx, uint256 registryAy);

    error UnpricedCategory(uint8 category);
    error InvalidFeeBps();
    error ZeroTreasuryAddress();
    error InvalidWindow();
    error InvalidRegistryPublicKey();
    error InvalidCategory(uint8 category);
    error ArrayLengthMismatch();
    error StaleOwnershipProof();
    error InvalidOwnershipProof();
    error NotJobClient();
    error JobNotOpen();
    error AcceptWindowClosed();
    error AcceptWindowOpen();
    error NotEligibleAssessor();
    error NotInvited();
    error NotJobAssessor();
    error JobNotAssigned();
    error ReportWindowClosed();
    error ReportNotSubmitted();
    error AutoReleaseWindowOpen();
    error AutoReleaseWindowClosed();
    error JobNotDisputed();
    error ReportWindowOpen();
    error InvalidAssessorBps();

    constructor(
        IERC20 meurc_,
        IOwnershipCredentialVerifier ownershipVerifier_,
        AssessorRegistry assessorRegistry_,
        uint256 registryAx_,
        uint256 registryAy_,
        address superAdmin,
        address treasury_
    ) {
        if (treasury_ == address(0)) revert ZeroTreasuryAddress();
        _validateRegistryPublicKey(registryAx_, registryAy_);
        treasury = treasury_;
        meurc = meurc_;
        ownershipVerifier = ownershipVerifier_;
        assessorRegistry = assessorRegistry_;
        registryAx = registryAx_;
        registryAy = registryAy_;
        _grantRole(DEFAULT_ADMIN_ROLE, superAdmin);
        _grantRole(SUPER_ADMIN, superAdmin);

        // Demo price list (mEURC, 6 decimals): cars 100, motorcycles 200, other vehicles 80, vessels 300.
        for (uint8 category = 0; category < CATEGORY_COUNT; category++) {
            uint256 price = category == 0 ? 100 : category == 2 ? 200 : category < 7 ? 80 : 300;
            _setCategoryPrice(category, price * 10 ** 6);
        }
    }

    function setCategoryPrice(uint8 category, uint256 price) external onlyRole(SUPER_ADMIN) {
        _setCategoryPrice(category, price);
    }

    function setCategoryPrices(uint8[] calldata categories, uint256[] calldata prices) external onlyRole(SUPER_ADMIN) {
        uint256 len = categories.length;
        if (len != prices.length) revert ArrayLengthMismatch();
        for (uint256 i = 0; i < len; i++) {
            _setCategoryPrice(categories[i], prices[i]);
        }
    }

    function setFee(uint256 feeBps_, address treasury_) external onlyRole(SUPER_ADMIN) {
        if (feeBps_ > MAX_FEE_BPS) revert InvalidFeeBps();
        if (treasury_ == address(0)) revert ZeroTreasuryAddress();
        feeBps = feeBps_;
        treasury = treasury_;
        emit FeeUpdated(feeBps_, treasury_);
    }

    function setWindows(
        uint256 waveWindow_,
        uint256 acceptWindow_,
        uint256 reportWindow_,
        uint256 autoReleaseWindow_
    ) external onlyRole(SUPER_ADMIN) {
        _validateWindow(waveWindow_);
        _validateWindow(acceptWindow_);
        _validateWindow(reportWindow_);
        _validateWindow(autoReleaseWindow_);
        waveWindow = waveWindow_;
        acceptWindow = acceptWindow_;
        reportWindow = reportWindow_;
        autoReleaseWindow = autoReleaseWindow_;
        emit WindowsUpdated(waveWindow_, acceptWindow_, reportWindow_, autoReleaseWindow_);
    }

    function setRegistryPublicKey(uint256 registryAx_, uint256 registryAy_) external onlyRole(SUPER_ADMIN) {
        _validateRegistryPublicKey(registryAx_, registryAy_);
        registryAx = registryAx_;
        registryAy = registryAy_;
        emit RegistryPublicKeyRotated(registryAx_, registryAy_);
    }

    /// @notice Posts a Job after verifying the ownership proof, locking the category price in escrow.
    function postJob(
        uint8 category,
        uint256 vehicleCommitment,
        bytes32 descriptionHash,
        string calldata descriptionCid,
        string calldata publicSummary,
        OwnershipProof calldata proof
    ) external nonReentrant returns (uint256 jobId) {
        uint256 price = categoryPrice[category];
        if (price == 0) revert UnpricedCategory(category);
        if (proof.timestamp > block.timestamp || block.timestamp - proof.timestamp >= PROOF_MAX_AGE) {
            revert StaleOwnershipProof();
        }
        uint256[6] memory pubSignals = [
            vehicleCommitment,
            registryAx,
            registryAy,
            uint256(category),
            proof.timestamp,
            uint256(uint160(msg.sender))
        ];
        if (!ownershipVerifier.verifyProof(proof.a, proof.b, proof.c, pubSignals)) revert InvalidOwnershipProof();

        jobId = ++jobCount;
        _jobs[jobId] = Job({
            client: msg.sender,
            category: category,
            status: JobStatus.Open,
            price: price,
            vehicleCommitment: vehicleCommitment,
            descriptionHash: descriptionHash,
            descriptionCid: descriptionCid,
            publicSummary: publicSummary,
            assessor: address(0),
            acceptDeadline: block.timestamp + acceptWindow,
            inviteRoot: bytes32(0),
            openToAll: false,
            reportDeadline: 0,
            reportHash: bytes32(0),
            reportCid: "",
            reportSubmittedAt: 0
        });
        meurc.safeTransferFrom(msg.sender, address(this), price);
        emit JobPosted(
            jobId, msg.sender, category, price, vehicleCommitment, descriptionHash, descriptionCid, publicSummary
        );
    }

    /// @notice Cancels an Open Job and refunds the full escrow to the Client, without a fee.
    function cancelJob(uint256 jobId) external nonReentrant {
        Job storage job = _jobs[jobId];
        if (job.client != msg.sender) revert NotJobClient();
        if (job.status != JobStatus.Open) revert JobNotOpen();
        job.status = JobStatus.Cancelled;
        meurc.safeTransfer(msg.sender, job.price);
        emit JobCancelled(jobId, msg.sender, job.price);
    }

    /// @notice Replaces the invite list of an Open Job with the next wave, or opens it to every eligible Assessor.
    function publishWave(uint256 jobId, bytes32 inviteRoot, bool openToAll) external onlyRole(MATCHER) {
        Job storage job = _jobs[jobId];
        if (job.status != JobStatus.Open) revert JobNotOpen();
        job.inviteRoot = inviteRoot;
        job.openToAll = openToAll;
        emit WavePublished(jobId, inviteRoot, openToAll);
    }

    /// @notice First eligible, invited Assessor to call wins the Job; later calls revert with `JobNotOpen`.
    function acceptJob(uint256 jobId, bytes32[] calldata proof) external {
        Job storage job = _jobs[jobId];
        if (job.status != JobStatus.Open) revert JobNotOpen();
        if (block.timestamp >= job.acceptDeadline) revert AcceptWindowClosed();
        if (!assessorRegistry.isEligible(msg.sender, job.category)) revert NotEligibleAssessor();
        if (!job.openToAll) {
            bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(jobId, msg.sender))));
            if (!MerkleProof.verify(proof, job.inviteRoot, leaf)) revert NotInvited();
        }
        job.status = JobStatus.Assigned;
        job.assessor = msg.sender;
        job.reportDeadline = block.timestamp + reportWindow;
        emit JobAccepted(jobId, msg.sender);
    }

    /// @notice Anyone can expire an Open Job past its accept deadline; the full escrow returns to the Client.
    function expireJob(uint256 jobId) external nonReentrant {
        Job storage job = _jobs[jobId];
        if (job.status != JobStatus.Open) revert JobNotOpen();
        if (block.timestamp < job.acceptDeadline) revert AcceptWindowOpen();
        job.status = JobStatus.Expired;
        meurc.safeTransfer(job.client, job.price);
        emit JobExpired(jobId, job.client, job.price);
    }

    /// @notice The assigned Assessor submits the encrypted Assessment Report's hash and IPFS CID.
    function submitReport(uint256 jobId, bytes32 reportHash, string calldata reportCid) external {
        Job storage job = _jobs[jobId];
        if (job.assessor != msg.sender) revert NotJobAssessor();
        if (job.status != JobStatus.Assigned) revert JobNotAssigned();
        if (block.timestamp >= job.reportDeadline) revert ReportWindowClosed();
        job.status = JobStatus.ReportSubmitted;
        job.reportHash = reportHash;
        job.reportCid = reportCid;
        job.reportSubmittedAt = block.timestamp;
        emit ReportSubmitted(jobId, msg.sender, reportHash, reportCid);
    }

    /// @notice The Client accepts the Assessment Report and releases the escrow to the Assessor minus the fee.
    function confirmJob(uint256 jobId) external nonReentrant {
        Job storage job = _jobs[jobId];
        if (job.client != msg.sender) revert NotJobClient();
        if (job.status != JobStatus.ReportSubmitted) revert ReportNotSubmitted();
        _complete(jobId, job, job.price);
        assessorRegistry.recordCompletedJob(job.assessor);
    }

    /// @notice The Assessor releases the escrow when the Client neither confirmed nor disputed in time.
    function claimAutoRelease(uint256 jobId) external nonReentrant {
        Job storage job = _jobs[jobId];
        if (job.assessor != msg.sender) revert NotJobAssessor();
        if (job.status != JobStatus.ReportSubmitted) revert ReportNotSubmitted();
        if (block.timestamp < job.reportSubmittedAt + autoReleaseWindow) revert AutoReleaseWindowOpen();
        _complete(jobId, job, job.price);
        assessorRegistry.recordCompletedJob(job.assessor);
    }

    /// @notice The Client disputes the Assessment Report before auto-release; the escrow stays locked.
    function openDispute(uint256 jobId) external {
        Job storage job = _jobs[jobId];
        if (job.client != msg.sender) revert NotJobClient();
        if (job.status != JobStatus.ReportSubmitted) revert ReportNotSubmitted();
        if (block.timestamp >= job.reportSubmittedAt + autoReleaseWindow) revert AutoReleaseWindowClosed();
        job.status = JobStatus.Disputed;
        assessorRegistry.recordDisputedJob(job.assessor);
        emit DisputeOpened(jobId, msg.sender);
    }

    /// @notice Super Admin splits a disputed escrow: `assessorBps` of the price goes to the Assessor (minus the fee
    ///         on that share), the rest returns to the Client without a fee.
    function resolveDispute(uint256 jobId, uint16 assessorBps) external onlyRole(SUPER_ADMIN) nonReentrant {
        Job storage job = _jobs[jobId];
        if (job.status != JobStatus.Disputed) revert JobNotDisputed();
        if (assessorBps > BPS) revert InvalidAssessorBps();
        _complete(jobId, job, job.price * assessorBps / BPS);
    }

    /// @notice After a missed report deadline the Client either takes a full refund (`reopen = false`) or reopens
    ///         the Job for a fresh invite wave with the escrow still locked (`reopen = true`).
    function reclaimMissed(uint256 jobId, bool reopen) external nonReentrant {
        Job storage job = _jobs[jobId];
        if (job.client != msg.sender) revert NotJobClient();
        if (job.status != JobStatus.Assigned) revert JobNotAssigned();
        if (block.timestamp < job.reportDeadline) revert ReportWindowOpen();
        address missedAssessor = job.assessor;
        assessorRegistry.recordMissedJob(missedAssessor);
        if (reopen) {
            job.status = JobStatus.Open;
            job.assessor = address(0);
            job.inviteRoot = bytes32(0);
            job.openToAll = false;
            job.acceptDeadline = block.timestamp + acceptWindow;
            emit JobReopened(jobId, missedAssessor, job.acceptDeadline);
        } else {
            job.status = JobStatus.Cancelled;
            meurc.safeTransfer(msg.sender, job.price);
            emit JobCancelled(jobId, msg.sender, job.price);
        }
    }

    function getJob(uint256 jobId) external view returns (Job memory) {
        return _jobs[jobId];
    }

    /// @dev Pays `share` of the escrow to the Assessor minus the fee on `share`; the rest returns to the Client fee-free.
    function _complete(uint256 jobId, Job storage job, uint256 share) private {
        job.status = JobStatus.Completed;
        uint256 fee = share * feeBps / BPS;
        uint256 assessorPayout = share - fee;
        uint256 clientRefund = job.price - share;
        if (assessorPayout > 0) meurc.safeTransfer(job.assessor, assessorPayout);
        if (fee > 0) meurc.safeTransfer(treasury, fee);
        if (clientRefund > 0) meurc.safeTransfer(job.client, clientRefund);
        emit JobCompleted(jobId, job.assessor, assessorPayout, fee, clientRefund);
    }

    function _setCategoryPrice(uint8 category, uint256 price) private {
        if (category >= CATEGORY_COUNT) revert InvalidCategory(category);
        categoryPrice[category] = price;
        emit CategoryPriceSet(category, price);
    }

    function _validateWindow(uint256 window) private pure {
        if (window < MIN_WINDOW || window > MAX_WINDOW) revert InvalidWindow();
    }

    function _validateRegistryPublicKey(uint256 registryAx_, uint256 registryAy_) private pure {
        if (
            (registryAx_ == 0 && registryAy_ == 0) || registryAx_ >= SNARK_SCALAR_FIELD
                || registryAy_ >= SNARK_SCALAR_FIELD
        ) revert InvalidRegistryPublicKey();
    }
}
