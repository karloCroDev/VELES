// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {DeployScript} from "../script/Deploy.s.sol";
import {MockEURC} from "../src/MockEURC.sol";
import {JobMarket} from "../src/JobMarket.sol";
import {AssessorRegistry} from "../src/AssessorRegistry.sol";

contract DeployScriptTest is Test {
    address internal matcher = makeAddr("matcher");

    function setUp() public {
        vm.setEnv("REGISTRY_PUBLIC_KEY_AX", "1");
        vm.setEnv("REGISTRY_PUBLIC_KEY_AY", "2");
        vm.setEnv("ISSUER_PUBLIC_KEY_AX", "3");
        vm.setEnv("ISSUER_PUBLIC_KEY_AY", "4");
        vm.setEnv("MATCHER_ADDRESS", vm.toString(matcher));
    }

    function test_DeployWiresRegistryAndGrantsMatcherAndJobMarketRoles() public {
        (, JobMarket market, AssessorRegistry registry) = new DeployScript().run();

        assertEq(address(market.assessorRegistry()), address(registry));
        assertTrue(market.hasRole(market.MATCHER(), matcher));
        assertTrue(registry.hasRole(registry.JOB_MARKET(), address(market)));
    }

    function test_TreasuryDefaultsToSuperAdminAndReadsEnv() public {
        (, JobMarket market,) = new DeployScript().run();
        assertTrue(market.hasRole(market.SUPER_ADMIN(), market.treasury()));

        address treasury = makeAddr("treasury");
        vm.setEnv("TREASURY_ADDRESS", vm.toString(treasury));
        (, market,) = new DeployScript().run();
        assertEq(market.treasury(), treasury);
    }
}
