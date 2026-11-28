// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

contract SetupTest is Test {
    function test_FoundryAndOpenZeppelinSetup() public pure {
        bytes32 root = bytes32(0);
        bytes32[] memory proof = new bytes32[](0);
        assertTrue(MerkleProof.verify(proof, root, root));
    }
}
