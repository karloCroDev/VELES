// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MockEURC} from "../src/MockEURC.sol";
import {JobMarket, IOwnershipCredentialVerifier} from "../src/JobMarket.sol";
import {OwnershipCredentialVerifier} from "../src/OwnershipCredentialVerifier.sol";
import {AssessorRegistry, IAssessorCredentialVerifier} from "../src/AssessorRegistry.sol";
import {AssessorCredentialVerifier} from "../src/AssessorCredentialVerifier.sol";

/// @title DeployScript
/// @notice Deploys MockEURC (mEURC), the ownershipCredential verifier, JobMarket, the assessorCredential
///         verifier and AssessorRegistry to Anvil or Sepolia.
/// @dev Requires REGISTRY_PUBLIC_KEY_AX / REGISTRY_PUBLIC_KEY_AY and ISSUER_PUBLIC_KEY_AX /
///      ISSUER_PUBLIC_KEY_AY and MATCHER_ADDRESS (see .env.example).
///      SUPER_ADMIN_ADDRESS defaults to the broadcasting account; role grants (MATCHER, JOB_MARKET) only
///      happen when the broadcaster is the SUPER_ADMIN. TREASURY_ADDRESS (platform fee recipient) defaults
///      to the SUPER_ADMIN.
contract DeployScript is Script {
    function run() public returns (MockEURC meurc, JobMarket market, AssessorRegistry assessorRegistry) {
        uint256 registryAx = vm.envUint("REGISTRY_PUBLIC_KEY_AX");
        uint256 registryAy = vm.envUint("REGISTRY_PUBLIC_KEY_AY");
        uint256 issuerAx = vm.envUint("ISSUER_PUBLIC_KEY_AX");
        uint256 issuerAy = vm.envUint("ISSUER_PUBLIC_KEY_AY");
        address matcher = vm.envAddress("MATCHER_ADDRESS");

        vm.startBroadcast();
        (, address broadcaster,) = vm.readCallers();
        address superAdmin = vm.envOr("SUPER_ADMIN_ADDRESS", broadcaster);
        address treasury = vm.envOr("TREASURY_ADDRESS", superAdmin);
        meurc = new MockEURC();
        OwnershipCredentialVerifier verifier = new OwnershipCredentialVerifier();
        AssessorCredentialVerifier assessorVerifier = new AssessorCredentialVerifier();
        assessorRegistry = new AssessorRegistry(
            IAssessorCredentialVerifier(address(assessorVerifier)), issuerAx, issuerAy, superAdmin
        );
        market = new JobMarket(
            meurc, IOwnershipCredentialVerifier(address(verifier)), assessorRegistry, registryAx,
            registryAy,
            superAdmin,
            treasury
        );
        console2.log("MockEURC (mEURC) deployed at:", address(meurc));
        console2.log("OwnershipCredentialVerifier deployed at:", address(verifier));
        console2.log("AssessorCredentialVerifier deployed at:", address(assessorVerifier));
        console2.log("AssessorRegistry deployed at:", address(assessorRegistry));
        console2.log("JobMarket deployed at:", address(market));
        if (superAdmin == broadcaster) {
            market.grantRole(market.MATCHER(), matcher);
            assessorRegistry.grantRole(assessorRegistry.JOB_MARKET(), address(market));
        } else {
            console2.log("SUPER_ADMIN must grant MATCHER on JobMarket and JOB_MARKET on AssessorRegistry");
        }
        vm.stopBroadcast();
    }
}
