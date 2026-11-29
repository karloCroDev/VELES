// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @notice Generated Groth16 verifier for the `assessorCredential` circuit.
interface IAssessorCredentialVerifier {
    function verifyProof(
        uint256[2] calldata pA,
        uint256[2][2] calldata pB,
        uint256[2] calldata pC,
        uint256[8] calldata pubSignals
    ) external view returns (bool);
}

/// @title AssessorRegistry
/// @notice On-chain pool of Assessors registered with a ZK proof of an Issuer-signed Credential.
contract AssessorRegistry is AccessControl {
    bytes32 public constant SUPER_ADMIN = keccak256("SUPER_ADMIN");
    /// @notice Held by JobMarket to update Assessor reputation counters.
    bytes32 public constant JOB_MARKET = keccak256("JOB_MARKET");
    /// @notice Max age of the `now` public input of an assessorCredential proof (same rule as JobMarket).
    uint256 public constant PROOF_MAX_AGE = 1 hours;

    struct Assessor {
        uint256 name;
        /// @dev Bitmask over asset category bit indices 0-13.
        uint256 categories;
        uint256 expiry;
        bool active;
        uint32 completedJobs;
        uint32 disputedJobs;
        uint32 missedJobs;
    }

    /// @notice Credential public inputs plus the Groth16 proof generated over them.
    struct AssessorProof {
        uint256 nullifier;
        uint256 name;
        uint256 categories;
        uint256 expiry;
        uint256 timestamp;
        uint256[2] a;
        uint256[2][2] b;
        uint256[2] c;
    }

    IAssessorCredentialVerifier public immutable assessorVerifier;
    /// @notice Issuer EdDSA (BabyJubJub) public key that must sign Assessor Credentials.
    uint256 public issuerAx;
    uint256 public issuerAy;

    mapping(uint256 nullifier => bool) public usedNullifiers;
    mapping(address assessor => Assessor) private _assessors;

    event AssessorRegistered(
        address indexed assessor, uint256 name, uint256 categories, uint256 expiry, uint256 nullifier
    );
    event AssessorRevoked(address indexed assessor, string reason);
    event IssuerPublicKeyRotated(uint256 issuerAx, uint256 issuerAy);

    error StaleAssessorProof();
    error ExpiredCredential();
    error NullifierUsed();
    error InvalidAssessorProof();

    constructor(IAssessorCredentialVerifier assessorVerifier_, uint256 issuerAx_, uint256 issuerAy_, address superAdmin) {
        assessorVerifier = assessorVerifier_;
        issuerAx = issuerAx_;
        issuerAy = issuerAy_;
        _grantRole(DEFAULT_ADMIN_ROLE, superAdmin);
        _grantRole(SUPER_ADMIN, superAdmin);
    }

    /// @notice Registers (or renews) msg.sender as an Assessor; counters survive a renewal.
    function register(AssessorProof calldata proof) external {
        if (proof.expiry <= block.timestamp) revert ExpiredCredential();
        if (proof.timestamp > block.timestamp || block.timestamp - proof.timestamp >= PROOF_MAX_AGE) {
            revert StaleAssessorProof();
        }
        if (usedNullifiers[proof.nullifier]) revert NullifierUsed();
        uint256[8] memory pubSignals = [
            proof.nullifier,
            issuerAx,
            issuerAy,
            proof.name,
            proof.categories,
            proof.expiry,
            proof.timestamp,
            uint256(uint160(msg.sender))
        ];
        if (!assessorVerifier.verifyProof(proof.a, proof.b, proof.c, pubSignals)) revert InvalidAssessorProof();

        usedNullifiers[proof.nullifier] = true;
        Assessor storage record = _assessors[msg.sender];
        record.name = proof.name;
        record.categories = proof.categories;
        record.expiry = proof.expiry;
        record.active = true;
        emit AssessorRegistered(msg.sender, proof.name, proof.categories, proof.expiry, proof.nullifier);
    }

    /// @notice True when `assessor` is active, unexpired and certified for the asset category bit index.
    function isEligible(address assessor, uint8 category) external view returns (bool) {
        Assessor storage record = _assessors[assessor];
        return record.active && record.expiry > block.timestamp && record.categories & (uint256(1) << category) != 0;
    }

    function revokeAssessor(address assessor, string calldata reason) external onlyRole(SUPER_ADMIN) {
        _assessors[assessor].active = false;
        emit AssessorRevoked(assessor, reason);
    }

    function setIssuerPublicKey(uint256 issuerAx_, uint256 issuerAy_) external onlyRole(SUPER_ADMIN) {
        issuerAx = issuerAx_;
        issuerAy = issuerAy_;
        emit IssuerPublicKeyRotated(issuerAx_, issuerAy_);
    }

    function recordCompletedJob(address assessor) external onlyRole(JOB_MARKET) {
        _assessors[assessor].completedJobs++;
    }

    function recordDisputedJob(address assessor) external onlyRole(JOB_MARKET) {
        _assessors[assessor].disputedJobs++;
    }

    function recordMissedJob(address assessor) external onlyRole(JOB_MARKET) {
        _assessors[assessor].missedJobs++;
    }

    function getAssessor(address assessor) external view returns (Assessor memory) {
        return _assessors[assessor];
    }
}
