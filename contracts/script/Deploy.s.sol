// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MockEURC} from "../src/MockEURC.sol";
import {JobMarket, IOwnershipCredentialVerifier} from "../src/JobMarket.sol";
import {OwnershipCredentialVerifier} from "../src/OwnershipCredentialVerifier.sol";

/// @title DeployScript
/// @notice Deploys MockEURC (mEURC), the ownershipCredential verifier and JobMarket to Anvil or Sepolia.
/// @dev Requires REGISTRY_PUBLIC_KEY_AX / REGISTRY_PUBLIC_KEY_AY (see .env.example).
///      SUPER_ADMIN_ADDRESS defaults to the broadcasting account.
contract DeployScript is Script {
    function run() public returns (MockEURC meurc, JobMarket market) {
        uint256 registryAx = vm.envUint("REGISTRY_PUBLIC_KEY_AX");
        uint256 registryAy = vm.envUint("REGISTRY_PUBLIC_KEY_AY");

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
        vm.stopBroadcast();
    }
}
