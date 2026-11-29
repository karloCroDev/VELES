// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MockEURC} from "../src/MockEURC.sol";
import {JobMarket, IOwnershipCredentialVerifier} from "../src/JobMarket.sol";
import {OwnershipCredentialVerifier} from "../src/OwnershipCredentialVerifier.sol";
import {AssessorRegistry, IAssessorCredentialVerifier} from "../src/AssessorRegistry.sol";
import {AssessorCredentialVerifier} from "../src/AssessorCredentialVerifier.sol";

/// @title DeployScript
/// @notice Deploys MockEURC (mEURC), OwnershipCredentialVerifier, AssessorCredentialVerifier,
///         AssessorRegistry and JobMarket to Anvil or Sepolia.
/// @dev Requires REGISTRY_PUBLIC_KEY_AX / REGISTRY_PUBLIC_KEY_AY, ISSUER_PUBLIC_KEY_AX /
///      ISSUER_PUBLIC_KEY_AY and MATCHER_ADDRESS (see .env.example).
///      SUPER_ADMIN_ADDRESS defaults to the broadcasting account; role grants (MATCHER, JOB_MARKET)
///      and optional parameter overrides (WAVE_WINDOW_SECONDS, ACCEPT_WINDOW_SECONDS,
///      REPORT_WINDOW_SECONDS, AUTO_RELEASE_WINDOW_SECONDS, FEE_BPS) are applied when the
///      broadcaster is SUPER_ADMIN. TREASURY_ADDRESS defaults to SUPER_ADMIN.
contract DeployScript is Script {
    uint256 public constant SEPOLIA_CHAIN_ID = 11_155_111;
    uint256 public constant DEFAULT_WAVE_WINDOW = 60;
    uint256 public constant DEFAULT_ACCEPT_WINDOW = 300;
    uint256 public constant DEFAULT_REPORT_WINDOW = 180;
    uint256 public constant DEFAULT_AUTO_RELEASE_WINDOW = 120;
    uint256 public constant DEFAULT_FEE_BPS = 1000;

    struct DeployConfig {
        uint256 registryAx;
        uint256 registryAy;
        uint256 issuerAx;
        uint256 issuerAy;
        address matcher;
        address superAdmin;
        address treasury;
        uint256 waveWindow;
        uint256 acceptWindow;
        uint256 reportWindow;
        uint256 autoReleaseWindow;
        uint256 feeBps;
    }

    function run() public returns (MockEURC meurc, JobMarket market, AssessorRegistry assessorRegistry) {
        vm.startBroadcast();
        (, address broadcaster,) = vm.readCallers();
        DeployConfig memory cfg = _readEnvConfig(broadcaster);
        (meurc, market, assessorRegistry) = _deploy(cfg, broadcaster);
        vm.stopBroadcast();
    }

    function deployWithConfig(DeployConfig memory cfg)
        public
        returns (MockEURC meurc, JobMarket market, AssessorRegistry assessorRegistry)
    {
        vm.startBroadcast();
        (, address broadcaster,) = vm.readCallers();
        if (cfg.superAdmin == address(0)) cfg.superAdmin = broadcaster;
        if (cfg.treasury == address(0)) cfg.treasury = cfg.superAdmin;
        (meurc, market, assessorRegistry) = _deploy(cfg, broadcaster);
        vm.stopBroadcast();
    }

    function _readEnvConfig(address broadcaster) internal view returns (DeployConfig memory cfg) {
        cfg.registryAx = vm.envUint("REGISTRY_PUBLIC_KEY_AX");
        cfg.registryAy = vm.envUint("REGISTRY_PUBLIC_KEY_AY");
        cfg.issuerAx = vm.envUint("ISSUER_PUBLIC_KEY_AX");
        cfg.issuerAy = vm.envUint("ISSUER_PUBLIC_KEY_AY");
        cfg.matcher = vm.envAddress("MATCHER_ADDRESS");
        cfg.superAdmin = _envAddressOr("SUPER_ADMIN_ADDRESS", broadcaster);
        cfg.treasury = _envAddressOr("TREASURY_ADDRESS", cfg.superAdmin);
        cfg.waveWindow = _envUintOr("WAVE_WINDOW_SECONDS", DEFAULT_WAVE_WINDOW);
        cfg.acceptWindow = _envUintOr("ACCEPT_WINDOW_SECONDS", DEFAULT_ACCEPT_WINDOW);
        cfg.reportWindow = _envUintOr("REPORT_WINDOW_SECONDS", DEFAULT_REPORT_WINDOW);
        cfg.autoReleaseWindow = _envUintOr("AUTO_RELEASE_WINDOW_SECONDS", DEFAULT_AUTO_RELEASE_WINDOW);
        cfg.feeBps = _envUintOr("FEE_BPS", DEFAULT_FEE_BPS);
    }

    function _deploy(DeployConfig memory cfg, address broadcaster)
        internal
        returns (MockEURC meurc, JobMarket market, AssessorRegistry assessorRegistry)
    {
        meurc = new MockEURC();
        OwnershipCredentialVerifier ownershipVerifier = new OwnershipCredentialVerifier();
        AssessorCredentialVerifier assessorVerifier = new AssessorCredentialVerifier();
        assessorRegistry = new AssessorRegistry(
            IAssessorCredentialVerifier(address(assessorVerifier)), cfg.issuerAx, cfg.issuerAy, cfg.superAdmin
        );
        market = new JobMarket(
            meurc,
            IOwnershipCredentialVerifier(address(ownershipVerifier)),
            assessorRegistry,
            cfg.registryAx,
            cfg.registryAy,
            cfg.superAdmin,
            cfg.treasury
        );

        bool windowsDiffer = cfg.waveWindow != market.waveWindow()
            || cfg.acceptWindow != market.acceptWindow()
            || cfg.reportWindow != market.reportWindow()
            || cfg.autoReleaseWindow != market.autoReleaseWindow();
        bool feeDiffers = cfg.feeBps != market.feeBps();

        if (cfg.superAdmin == broadcaster) {
            market.grantRole(market.MATCHER(), cfg.matcher);
            assessorRegistry.grantRole(assessorRegistry.JOB_MARKET(), address(market));
            if (windowsDiffer) {
                market.setWindows(cfg.waveWindow, cfg.acceptWindow, cfg.reportWindow, cfg.autoReleaseWindow);
            }
            if (feeDiffers) {
                market.setFee(cfg.feeBps, cfg.treasury);
            }
        } else {
            console2.log("SUPER_ADMIN must grant MATCHER on JobMarket and JOB_MARKET on AssessorRegistry");
            if (windowsDiffer || feeDiffers) {
                console2.log("SUPER_ADMIN must also apply custom window/fee overrides on JobMarket");
            }
        }

        _logDeployment(meurc, ownershipVerifier, assessorVerifier, assessorRegistry, market);
    }

    function _logDeployment(
        MockEURC meurc,
        OwnershipCredentialVerifier ownershipVerifier,
        AssessorCredentialVerifier assessorVerifier,
        AssessorRegistry assessorRegistry,
        JobMarket market
    ) internal view {
        console2.log("MockEURC (mEURC) deployed at:", address(meurc));
        console2.log("OwnershipCredentialVerifier deployed at:", address(ownershipVerifier));
        console2.log("AssessorCredentialVerifier deployed at:", address(assessorVerifier));
        console2.log("AssessorRegistry deployed at:", address(assessorRegistry));
        console2.log("JobMarket deployed at:", address(market));
        console2.log("");
        console2.log("# --- Copy into .env ---");
        console2.log(string.concat("CHAIN_ID=", vm.toString(block.chainid)));
        console2.log(string.concat("MOCK_EURC_ADDRESS=", vm.toString(address(meurc))));
        console2.log(string.concat("ASSESSOR_REGISTRY_ADDRESS=", vm.toString(address(assessorRegistry))));
        console2.log(string.concat("JOB_MARKET_ADDRESS=", vm.toString(address(market))));
        console2.log(string.concat("JOB_MARKET_DEPLOY_BLOCK=", vm.toString(block.number)));
        console2.log(string.concat("NEXT_PUBLIC_CHAIN_ID=", vm.toString(block.chainid)));
        if (block.chainid == SEPOLIA_CHAIN_ID) {
            console2.log(string.concat("NEXT_PUBLIC_MOCK_EURC_ADDRESS_SEPOLIA=", vm.toString(address(meurc))));
        } else {
            console2.log(string.concat("NEXT_PUBLIC_MOCK_EURC_ADDRESS_ANVIL=", vm.toString(address(meurc))));
        }
        console2.log(string.concat("NEXT_PUBLIC_ASSESSOR_REGISTRY_ADDRESS=", vm.toString(address(assessorRegistry))));
        console2.log(string.concat("NEXT_PUBLIC_JOB_MARKET_ADDRESS=", vm.toString(address(market))));
    }

    function _envAddressOr(string memory key, address fallbackValue) internal view returns (address) {
        string memory raw = vm.envOr(key, string(""));
        if (bytes(raw).length == 0) return fallbackValue;
        return vm.parseAddress(raw);
    }

    function _envUintOr(string memory key, uint256 fallbackValue) internal view returns (uint256) {
        string memory raw = vm.envOr(key, string(""));
        if (bytes(raw).length == 0) return fallbackValue;
        return vm.parseUint(raw);
    }
}
