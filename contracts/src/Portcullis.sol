// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice Allowance manager in which every grant has a hard cap and an expiry. Owners approve
///         this contract once on the token, then grant spenders here.
contract Portcullis {
    uint48 public constant MAX_TTL = 1 days;

    struct Allowance {
        uint160 amount;
        uint48 expiration;
        uint48 nonce; // bumped on every grant and lockdown
    }

    struct TokenSpender {
        address token;
        address spender;
    }

    mapping(address owner => mapping(address token => mapping(address spender => Allowance))) public allowance;

    event Approval(
        address indexed owner, address indexed token, address indexed spender, uint160 amount, uint48 expiration
    );
    event Lockdown(address indexed owner, address indexed token, address indexed spender);

    error InvalidExpiration(uint256 expiration);
    error AllowanceExpired(uint256 expiration);
    error InsufficientAllowance(uint256 amount);
    error TransferFailed();

    function approve(address token, address spender, uint160 amount, uint48 expiration) public {
        if (expiration <= block.timestamp || expiration > block.timestamp + MAX_TTL) {
            revert InvalidExpiration(expiration);
        }
        Allowance storage a = allowance[msg.sender][token][spender];
        a.amount = amount;
        a.expiration = expiration;
        a.nonce++;
        emit Approval(msg.sender, token, spender, amount, expiration);
    }

    /// @notice Grant that lapses `ttl` seconds from now. A contract cannot observe the owner's
    ///         authorisation window, so pick a `ttl` no longer than it.
    function approveForWindow(address token, address spender, uint160 amount, uint48 ttl) external {
        approve(token, spender, amount, uint48(block.timestamp) + ttl);
    }

    function transferFrom(address from, address to, uint160 amount, address token) external {
        Allowance storage a = allowance[from][token][msg.sender];
        if (block.timestamp > a.expiration) revert AllowanceExpired(a.expiration);
        uint160 remaining = a.amount;
        if (amount > remaining) revert InsufficientAllowance(remaining);
        a.amount = remaining - amount;
        _safeTransferFrom(token, from, to, amount);
    }

    function lockdown(TokenSpender[] calldata grants) external {
        for (uint256 i; i < grants.length; ++i) {
            Allowance storage a = allowance[msg.sender][grants[i].token][grants[i].spender];
            a.amount = 0;
            a.expiration = 0;
            a.nonce++;
            emit Lockdown(msg.sender, grants[i].token, grants[i].spender);
        }
    }

    /// @dev Accepts tokens that return nothing, but only from an address that has code.
    function _safeTransferFrom(address token, address from, address to, uint256 amount) private {
        (bool ok, bytes memory ret) =
            token.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", from, to, amount));
        bool success = ok && (ret.length == 0 ? token.code.length > 0 : abi.decode(ret, (bool)));
        if (!success) revert TransferFailed();
    }
}
