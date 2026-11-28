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
///      ISSUER_PUBLIC_KEY_AY (see .env.example).
///      SUPER_ADMIN_ADDRESS defaults to the broadcasting account.
contract DeployScript is Script {
    function run() public returns (MockEURC meurc, JobMarket market, AssessorRegistry assessorRegistry) {
        uint256 registryAx = vm.envUint("REGISTRY_PUBLIC_KEY_AX");
        uint256 registryAy = vm.envUint("REGISTRY_PUBLIC_KEY_AY");
        uint256 issuerAx = vm.envUint("ISSUER_PUBLIC_KEY_AX");
        uint256 issuerAy = vm.envUint("ISSUER_PUBLIC_KEY_AY");

        vm.startBroadcast();
        address superAdmin = vm.envOr("SUPER_ADMIN_ADDRESS", msg.sender);
        meurc = new MockEURC();
        OwnershipCredentialVerifier verifier = new OwnershipCredentialVerifier();
        market = new JobMarket(
            meurc, IOwnershipCredentialVerifier(address(verifier)), registryAx, registryAy, superAdmin
        );
        console2.log("MockEURC (mEURC) deployed at:", address(meurc));
        console2.log("OwnershipCredentialVerifier deployed at:", address(verifier));
        console2.log("JobMarket deployed at:", address(market));
        AssessorCredentialVerifier assessorVerifier = new AssessorCredentialVerifier();
        assessorRegistry = new AssessorRegistry(
            IAssessorCredentialVerifier(address(assessorVerifier)), issuerAx, issuerAy, superAdmin
        );
        console2.log("AssessorCredentialVerifier deployed at:", address(assessorVerifier));
        console2.log("AssessorRegistry deployed at:", address(assessorRegistry));
        vm.stopBroadcast();
    }
}
