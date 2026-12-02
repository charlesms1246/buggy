// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "./FailClosedPQ.sol";

/// @notice Smart wallet that acts only on an ML-DSA-87 signature from its owner's registered,
///         possession-proven key. The transaction sender is just a relayer.
contract QGuard {
    bytes32 public constant EXEC_TYPEHASH = keccak256("BUGGY_QGUARD_EXEC_V1");
    bytes32 public constant ERC1271_TYPEHASH = keccak256("BUGGY_QGUARD_1271_V1");
    bytes4 private constant ERC1271_MAGIC = 0x1626ba7e;

    address public immutable owner;
    uint256 public nonce;

    event Executed(uint256 indexed nonce, address indexed to, uint256 value, bool success, bytes returndata);

    error DeadlineExpired(uint256 deadline);
    error InnerCallFailed(bytes returndata);

    constructor(address owner_) {
        owner = owner_;
    }

    receive() external payable {}

    /// @notice The exact bytes the owner signs to authorise one call.
    function executeMessage(address to, uint256 value, bytes calldata data, uint256 nonce_, uint256 deadline)
        public
        view
        returns (bytes memory)
    {
        return abi.encode(EXEC_TYPEHASH, block.chainid, address(this), to, value, keccak256(data), nonce_, deadline);
    }

    function erc1271Message(bytes32 hash) public view returns (bytes memory) {
        return abi.encode(ERC1271_TYPEHASH, block.chainid, address(this), hash);
    }

    /// @dev A failing inner call reverts the whole transaction, so the nonce is not consumed and
    ///      the same signature stays usable until its deadline.
    function execute(address to, uint256 value, bytes calldata data, bytes calldata mldsaSig, uint256 deadline)
        external
        returns (bytes memory)
    {
        if (block.timestamp > deadline) revert DeadlineExpired(deadline);
        uint256 current = nonce;
        FailClosedPQ.verify(
            FailClosedPQ.requireProvenKey(owner), mldsaSig, executeMessage(to, value, data, current, deadline)
        );
        nonce = current + 1;

        (bool success, bytes memory returndata) = to.call{value: value}(data);
        if (!success) revert InnerCallFailed(returndata);
        emit Executed(current, to, value, success, returndata);
        return returndata;
    }

    /// @notice ERC-1271. Reverts, rather than answering, if the precompiles are unavailable.
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4) {
        bool valid = FailClosedPQ.isValid(FailClosedPQ.requireProvenKey(owner), signature, erc1271Message(hash));
        return valid ? ERC1271_MAGIC : bytes4(0xffffffff);
    }
}
