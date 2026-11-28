// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {MockEURC} from "../src/MockEURC.sol";

contract MockEURCTest is Test {
    MockEURC internal meurc;
    address internal client = makeAddr("client");
    address internal assessor = makeAddr("assessor");

    function setUp() public {
        meurc = new MockEURC();
    }

    function test_MetadataAndDecimals() public view {
        assertEq(meurc.name(), "Mock EURC");
        assertEq(meurc.symbol(), "mEURC");
        assertEq(meurc.decimals(), 6);
        assertEq(meurc.FAUCET_AMOUNT(), 1_000_000_000);
    }

    function test_FaucetMintsOneThousandMeurc() public {
        vm.expectEmit(true, false, false, true, address(meurc));
        emit MockEURC.FaucetClaimed(client, 1_000_000_000);

        vm.prank(client);
        uint256 minted = meurc.faucet();

        assertEq(minted, 1_000_000_000);
        assertEq(meurc.balanceOf(client), 1_000_000_000);
        assertEq(meurc.totalSupply(), 1_000_000_000);
    }

    function test_FaucetAllowsRepeatedClaimsWithoutCooldown() public {
        vm.startPrank(client);
        meurc.faucet();
        assertEq(meurc.balanceOf(client), 1_000_000_000);

        meurc.faucet();
        assertEq(meurc.balanceOf(client), 2_000_000_000);

        meurc.faucet();
        assertEq(meurc.balanceOf(client), 3_000_000_000);
        vm.stopPrank();
    }

    function test_MintArbitraryAmount() public {
        uint256 customAmount = 250_500_000; // 250.50 mEURC
        meurc.mint(assessor, customAmount);
        assertEq(meurc.balanceOf(assessor), customAmount);
    }

    function testFuzz_MintAndTransfer(uint96 mintAmount, uint96 transferAmount) public {
        vm.assume(transferAmount <= mintAmount);

        meurc.mint(client, mintAmount);
        assertEq(meurc.balanceOf(client), mintAmount);

        vm.prank(client);
        bool ok = meurc.transfer(assessor, transferAmount);
        assertTrue(ok);

        assertEq(meurc.balanceOf(client), uint256(mintAmount) - uint256(transferAmount));
        assertEq(meurc.balanceOf(assessor), transferAmount);
    }
}
