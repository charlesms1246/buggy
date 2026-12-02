// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../FailClosedPQ.sol";

/// @notice The same vault with its gate routed through FailClosedPQ.
contract GuardedVault {
    address public immutable pqcPrecompile;
    bytes public pubkey;
    uint256 public nonce;

    event Withdrawn(address indexed to, uint256 amount);

    constructor(address pqcPrecompile_, bytes memory pubkey_) {
        pqcPrecompile = pqcPrecompile_;
        pubkey = pubkey_;
    }

    receive() external payable {}

    function withdrawMessage(address to, uint256 amount, uint256 nonce_) public view returns (bytes memory) {
        return abi.encode(block.chainid, address(this), to, amount, nonce_);
    }

    function withdraw(address payable to, uint256 amount, bytes calldata signature) external {
        FailClosedPQ.verifyAt(pqcPrecompile, pubkey, signature, withdrawMessage(to, amount, nonce++));
        emit Withdrawn(to, amount);
        (bool sent,) = to.call{value: amount}("");
        require(sent, "send failed");
    }
}
