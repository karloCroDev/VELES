// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MockEURC} from "../src/MockEURC.sol";

/// @title DeployScript
/// @notice Deploys the 6-decimal MockEURC (mEURC) stablecoin contract to Anvil or Sepolia.
contract DeployScript is Script {
    function run() public returns (MockEURC meurc) {
        vm.startBroadcast();
        meurc = new MockEURC();
        console2.log("MockEURC (mEURC) deployed at:", address(meurc));
        vm.stopBroadcast();
    }
}
