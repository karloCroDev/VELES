// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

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
    /// @notice Max age of the `timestamp` public input of an ownership proof.
    uint256 public constant PROOF_MAX_AGE = 1 hours;

    /// @dev Full lifecycle from the spec; this contract implements Open -> Cancelled so far.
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
    /// @notice Registry EdDSA (BabyJubJub) public key that must sign ownership Credentials.
    uint256 public immutable registryAx;
    uint256 public immutable registryAy;

    /// @notice Fixed assessment price in mEURC base units per asset category bit index.
    mapping(uint8 category => uint256 price) public categoryPrice;
    uint256 public jobCount;
    mapping(uint256 jobId => Job) private _jobs;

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
    event CategoryPriceSet(uint8 indexed category, uint256 price);

    error UnpricedCategory(uint8 category);
    error StaleOwnershipProof();
    error InvalidOwnershipProof();
    error NotJobClient();
    error JobNotOpen();

    constructor(
        IERC20 meurc_,
        IOwnershipCredentialVerifier ownershipVerifier_,
        uint256 registryAx_,
        uint256 registryAy_,
        address superAdmin
    ) {
        meurc = meurc_;
        ownershipVerifier = ownershipVerifier_;
        registryAx = registryAx_;
        registryAy = registryAy_;
        _grantRole(DEFAULT_ADMIN_ROLE, superAdmin);
        _grantRole(SUPER_ADMIN, superAdmin);

        // Demo price list (mEURC, 6 decimals): cars 100, motorcycles 200, other vehicles 80, vessels 300.
        for (uint8 category = 0; category < 14; category++) {
            uint256 price = category == 0 ? 100 : category == 2 ? 200 : category < 7 ? 80 : 300;
            _setCategoryPrice(category, price * 10 ** 6);
        }
    }

    function setCategoryPrice(uint8 category, uint256 price) external onlyRole(SUPER_ADMIN) {
        _setCategoryPrice(category, price);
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
            publicSummary: publicSummary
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

    function getJob(uint256 jobId) external view returns (Job memory) {
        return _jobs[jobId];
    }

    function _setCategoryPrice(uint8 category, uint256 price) private {
        categoryPrice[category] = price;
        emit CategoryPriceSet(category, price);
    }
}
