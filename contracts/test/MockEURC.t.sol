// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {MockEURC} from "../src/MockEURC.sol";

contract MockEURCTest is Test {
    MockEURC internal token;
    address internal client = makeAddr("client");
    address internal assessor = makeAddr("assessor");

    function setUp() public {
        token = new MockEURC();
    }

    function test_MetadataAndDecimals() public view {
        assertEq(token.name(), "Mock EURC");
        assertEq(token.symbol(), "mEURC");
        assertEq(token.decimals(), 6);
        assertEq(token.FAUCET_AMOUNT(), 1_000_000_000);
    }

    function test_FaucetMintsOneThousandMeurc() public {
        vm.expectEmit(true, false, false, true, address(token));
        emit MockEURC.FaucetClaimed(client, 1_000_000_000);

        vm.prank(client);
        uint256 minted = token.faucet();

        assertEq(minted, 1_000_000_000);
        assertEq(token.balanceOf(client), 1_000_000_000);
        assertEq(token.totalSupply(), 1_000_000_000);
    }

    function test_FaucetAllowsRepeatedClaimsWithoutCooldown() public {
        vm.startPrank(client);
        token.faucet();
        assertEq(token.balanceOf(client), 1_000_000_000);

        token.faucet();
        assertEq(token.balanceOf(client), 2_000_000_000);

        token.faucet();
        assertEq(token.balanceOf(client), 3_000_000_000);
        vm.stopPrank();
    }

    function test_MintArbitraryAmount() public {
        uint256 customAmount = 250_500_000; // 250.50 mEURC
        token.mint(assessor, customAmount);
        assertEq(token.balanceOf(assessor), customAmount);
    }

    function testFuzz_MintAndTransfer(uint96 mintAmount, uint96 transferAmount) public {
        vm.assume(transferAmount <= mintAmount);

        token.mint(client, mintAmount);
        assertEq(token.balanceOf(client), mintAmount);

        vm.prank(client);
        bool ok = token.transfer(assessor, transferAmount);
        assertTrue(ok);

        assertEq(token.balanceOf(client), uint256(mintAmount) - uint256(transferAmount));
        assertEq(token.balanceOf(assessor), transferAmount);
    }
}
