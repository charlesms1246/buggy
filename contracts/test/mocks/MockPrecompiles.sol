// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @dev Stand-in verifier. A "signature" is 4627 bytes starting with keccak256(pubkey, message).
contract MockPQCVerify {
    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message)
        external
        pure
        returns (bool)
    {
        return signature.length == 4627 && bytes32(signature[:32]) == keccak256(abi.encode(pubkey, message));
    }
}

library MockSig {
    function sign(bytes memory pubkey, bytes memory message) internal pure returns (bytes memory) {
        return abi.encodePacked(keccak256(abi.encode(pubkey, message)), new bytes(4627 - 32));
    }

    function forged() internal pure returns (bytes memory) {
        return new bytes(4627);
    }

    function pubkey(bytes1 fill) internal pure returns (bytes memory k) {
        k = new bytes(2592);
        k[0] = fill;
    }
}

contract MockPrism {
    function rlConsensusParams() external pure returns (uint256, uint256, uint256, uint256) {
        return (5000, 100, 100, 1);
    }
}

contract MockAIRisk {
    function aiRiskScore(bytes calldata) external pure returns (uint256, uint8) {
        return (100, 0);
    }
}

contract MockAIAnomaly {
    function aiAnomalyCheck(address, uint256) external pure returns (uint256, bool) {
        return (100, false);
    }
}

/// @dev Replies to anything with the bytes it was built with.
contract MockRaw {
    bytes private _reply;

    constructor(bytes memory reply) {
        _reply = reply;
    }

    fallback() external {
        bytes memory r = _reply;
        assembly {
            return(add(r, 32), mload(r))
        }
    }
}

contract MockAlwaysTrue {
    fallback() external {
        assembly {
            mstore(0, 1)
            return(0, 32)
        }
    }
}

contract MockReverts {
    fallback() external {
        revert();
    }
}
