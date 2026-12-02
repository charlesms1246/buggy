// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {MockPQCVerify, MockSig} from "./mocks/MockPrecompiles.sol";

/// @dev "Testnet profile" etches or mocks the precompiles. Without these helpers a test runs
///      under the "mainnet profile": the precompile addresses are empty.
abstract contract PQTestBase is Test {
    function _activateVerify() internal {
        vm.etch(FailClosedPQ.PQC_VERIFY, address(new MockPQCVerify()).code);
    }

    function _setKey(address account, bool registered, uint8 alg, bytes memory pubkey, bool proven) internal {
        vm.mockCall(
            FailClosedPQ.PQC_KEYSTATUS,
            abi.encodeWithSignature("pqcKeyStatus(address)", account),
            abi.encode(registered, alg, pubkey, proven)
        );
    }
}
