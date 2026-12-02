// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../FailClosedPQ.sol";

/// @notice DELIBERATELY VULNERABLE. For demonstration only.
///         The PQ gate trusts the staticcall's `ok` flag and inspects the verdict only when a
///         reply happens to exist. Where the precompile is active, forged signatures are
///         rejected and the vault looks correct. Where it is inactive, the call succeeds with no
///         reply and any signature opens the vault.
contract NaiveVault {
    address public immutable pqcPrecompile;
    bytes public pubkey;
    uint256 public nonce;

    event Withdrawn(address indexed to, uint256 amount);

    error BadSignature();

    constructor(address pqcPrecompile_, bytes memory pubkey_) {
        pqcPrecompile = pqcPrecompile_;
        pubkey = pubkey_;
    }

    receive() external payable {}

    function withdrawMessage(address to, uint256 amount, uint256 nonce_) public view returns (bytes memory) {
        return abi.encode(block.chainid, address(this), to, amount, nonce_);
    }

    function withdraw(address payable to, uint256 amount, bytes calldata signature) external {
        (bool ok, bytes memory ret) =
            pqcPrecompile.staticcall(FailClosedPQ.encodeVerify(pubkey, signature, withdrawMessage(to, amount, nonce++)));
        if (!ok) revert BadSignature();
        if (ret.length > 0 && !abi.decode(ret, (bool))) revert BadSignature(); // the bug: no reply passes
        emit Withdrawn(to, amount);
        (bool sent,) = to.call{value: amount}("");
        require(sent, "send failed");
    }
}
