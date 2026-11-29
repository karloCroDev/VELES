// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {DeployScript} from "../script/Deploy.s.sol";
import {MockEURC} from "../src/MockEURC.sol";
import {JobMarket} from "../src/JobMarket.sol";
import {AssessorRegistry} from "../src/AssessorRegistry.sol";

contract DeployScriptTest is Test {
    address internal matcher = makeAddr("matcher");

    function _defaultConfig() internal view returns (DeployScript.DeployConfig memory) {
        return DeployScript.DeployConfig({
            registryAx: 1,
            registryAy: 2,
            issuerAx: 3,
            issuerAy: 4,
            matcher: matcher,
            superAdmin: address(0),
            treasury: address(0),
            waveWindow: 60,
            acceptWindow: 300,
            reportWindow: 180,
            autoReleaseWindow: 120,
            feeBps: 1000
        });
    }

    function test_DeployWiresAllFiveContractsAndGrantsRoles() public {
        (MockEURC meurc, JobMarket market, AssessorRegistry registry) =
            new DeployScript().deployWithConfig(_defaultConfig());

        assertGt(address(meurc).code.length, 0);
        assertGt(address(market.ownershipVerifier()).code.length, 0);
        assertGt(address(registry.assessorVerifier()).code.length, 0);
        assertGt(address(registry).code.length, 0);
        assertGt(address(market).code.length, 0);

        assertEq(address(market.meurc()), address(meurc));
        assertEq(address(market.assessorRegistry()), address(registry));
        assertEq(market.registryAx(), 1);
        assertEq(market.registryAy(), 2);
        assertEq(registry.issuerAx(), 3);
        assertEq(registry.issuerAy(), 4);
        assertTrue(market.hasRole(market.MATCHER(), matcher));
        assertTrue(registry.hasRole(registry.JOB_MARKET(), address(market)));
        assertTrue(market.hasRole(market.SUPER_ADMIN(), market.treasury()));
    }

    function test_DeployUsesDemoParametersByDefault() public {
        (, JobMarket market,) = new DeployScript().deployWithConfig(_defaultConfig());

        assertEq(market.waveWindow(), 60);
        assertEq(market.acceptWindow(), 300);
        assertEq(market.reportWindow(), 180);
        assertEq(market.autoReleaseWindow(), 120);
        assertEq(market.feeBps(), 1000);
        assertEq(market.categoryPrice(0), 100 * 10 ** 6);
        assertEq(market.categoryPrice(1), 80 * 10 ** 6);
        assertEq(market.categoryPrice(2), 200 * 10 ** 6);
        assertEq(market.categoryPrice(7), 300 * 10 ** 6);
    }

    function test_DeployHandlesExternalSuperAdminWithoutReverting() public {
        DeployScript.DeployConfig memory cfg = _defaultConfig();
        address externalAdmin = makeAddr("externalSuperAdmin");
        cfg.superAdmin = externalAdmin;
        cfg.feeBps = 500;

        (, JobMarket market, AssessorRegistry registry) = new DeployScript().deployWithConfig(cfg);

        assertTrue(market.hasRole(market.SUPER_ADMIN(), externalAdmin));
        assertTrue(registry.hasRole(registry.SUPER_ADMIN(), externalAdmin));
        assertEq(market.treasury(), externalAdmin);
        assertFalse(market.hasRole(market.MATCHER(), matcher));
        assertFalse(registry.hasRole(registry.JOB_MARKET(), address(market)));
        assertEq(market.feeBps(), 1000);
    }

    /// @notice Exercises `run()` end-to-end with process env variables sequentially to avoid
    ///         cross-test races on process-global `vm.setEnv`.
    function test_RunReadsRequiredAndOptionalEnvVars() public {
        vm.setEnv("REGISTRY_PUBLIC_KEY_AX", "1");
        vm.setEnv("REGISTRY_PUBLIC_KEY_AY", "2");
        vm.setEnv("ISSUER_PUBLIC_KEY_AX", "3");
        vm.setEnv("ISSUER_PUBLIC_KEY_AY", "4");
        vm.setEnv("MATCHER_ADDRESS", vm.toString(matcher));
        vm.setEnv("SUPER_ADMIN_ADDRESS", "");
        vm.setEnv("TREASURY_ADDRESS", "");
        vm.setEnv("WAVE_WINDOW_SECONDS", "");
        vm.setEnv("ACCEPT_WINDOW_SECONDS", "");
        vm.setEnv("REPORT_WINDOW_SECONDS", "");
        vm.setEnv("AUTO_RELEASE_WINDOW_SECONDS", "");
        vm.setEnv("FEE_BPS", "");

        // 1. Default demo parameters and broadcaster as superAdmin / treasury.
        (MockEURC meurc, JobMarket market, AssessorRegistry registry) = new DeployScript().run();
        assertGt(address(meurc).code.length, 0);
        assertEq(address(market.assessorRegistry()), address(registry));
        assertTrue(market.hasRole(market.MATCHER(), matcher));
        assertTrue(registry.hasRole(registry.JOB_MARKET(), address(market)));
        assertTrue(market.hasRole(market.SUPER_ADMIN(), market.treasury()));
        assertEq(market.waveWindow(), 60);
        assertEq(market.acceptWindow(), 300);
        assertEq(market.reportWindow(), 180);
        assertEq(market.autoReleaseWindow(), 120);
        assertEq(market.feeBps(), 1000);

        // 2. Optional env overrides for treasury, windows, and fee.
        address treasury = makeAddr("treasury");
        vm.setEnv("TREASURY_ADDRESS", vm.toString(treasury));
        vm.setEnv("WAVE_WINDOW_SECONDS", "900");
        vm.setEnv("ACCEPT_WINDOW_SECONDS", "86400");
        vm.setEnv("REPORT_WINDOW_SECONDS", "432000");
        vm.setEnv("AUTO_RELEASE_WINDOW_SECONDS", "259200");
        vm.setEnv("FEE_BPS", "750");

        (, market,) = new DeployScript().run();
        assertEq(market.treasury(), treasury);
        assertEq(market.waveWindow(), 900);
        assertEq(market.acceptWindow(), 86400);
        assertEq(market.reportWindow(), 432000);
        assertEq(market.autoReleaseWindow(), 259200);
        assertEq(market.feeBps(), 750);

        // 3. External SUPER_ADMIN_ADDRESS override.
        address externalAdmin = makeAddr("externalSuperAdminEnv");
        vm.setEnv("SUPER_ADMIN_ADDRESS", vm.toString(externalAdmin));
        vm.setEnv("TREASURY_ADDRESS", "");

        (, market, registry) = new DeployScript().run();
        assertTrue(market.hasRole(market.SUPER_ADMIN(), externalAdmin));
        assertTrue(registry.hasRole(registry.SUPER_ADMIN(), externalAdmin));
        assertEq(market.treasury(), externalAdmin);
    }
}
