// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title MockEURC (mEURC)
/// @notice 6-decimal mock Euro stablecoin locked in escrow by a Client when posting a Job
///         and distributed upon Assessment Report completion or dispute resolution.
contract MockEURC is ERC20 {
    /// @notice Fixed amount minted per faucet call: 1,000.000000 mEURC (1,000 * 10^6 base units).
    uint256 public constant FAUCET_AMOUNT = 1_000 * 10 ** 6;

    /// @notice Emitted whenever a caller claims test mEURC from the cooldown-free faucet.
    event FaucetClaimed(address indexed recipient, uint256 amount);

    constructor() ERC20("Mock EURC", "mEURC") {}

    /// @notice mEURC uses 6 decimal places to match EURC/USDC conventions.
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Cooldown-free faucet that mints 1,000 mEURC (1_000_000_000 base units) to msg.sender.
    function faucet() external returns (uint256 amount) {
        amount = FAUCET_AMOUNT;
        _mint(msg.sender, amount);
        emit FaucetClaimed(msg.sender, amount);
    }

    /// @notice Mint arbitrary mEURC amount for test and demo seeding.
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
