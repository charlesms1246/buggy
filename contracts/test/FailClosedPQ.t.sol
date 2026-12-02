// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {PQTestBase} from "./Base.t.sol";
import {MockSig, MockRaw, MockReverts} from "./mocks/MockPrecompiles.sol";

contract Harness {
    function verify(bytes memory k, bytes memory s, bytes memory m) external view {
        FailClosedPQ.verify(k, s, m);
    }

    function isValidAt(address p, bytes memory k, bytes memory s, bytes memory m) external view returns (bool) {
        return FailClosedPQ.isValidAt(p, k, s, m);
    }

    function keyStatus(address a) external view returns (FailClosedPQ.KeyStatus memory) {
        return FailClosedPQ.keyStatus(a);
    }

    function requireProvenKey(address a) external view returns (bytes memory) {
        return FailClosedPQ.requireProvenKey(a);
    }
}

contract FailClosedPQTest is PQTestBase {
    Harness h = new Harness();
    bytes key = MockSig.pubkey(0x01);
    address alice = address(0xA11CE);

    function _inactive(address p) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, p);
    }

    function _malformed(address p) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(FailClosedPQ.MalformedReturn.selector, p);
    }

    // Mainnet profile: nothing etched.
    function test_inactiveVerifyReverts() public {
        vm.expectRevert(_inactive(FailClosedPQ.PQC_VERIFY));
        h.verify(key, MockSig.forged(), "m");
    }

    function test_inactiveKeyStatusReverts() public {
        vm.expectRevert(_inactive(FailClosedPQ.PQC_KEYSTATUS));
        h.requireProvenKey(alice);
    }

    function test_verifySelector() public pure {
        assertEq(bytes4(FailClosedPQ.encodeVerify("", "", "")), bytes4(0xf52bde0a));
    }

    function test_codelessVerifierReverts() public {
        address p = address(0xC0DE);
        vm.expectRevert(_inactive(p));
        h.isValidAt(p, key, "", "");
    }

    function test_validSignature() public {
        _activateVerify();
        h.verify(key, MockSig.sign(key, "m"), "m");
    }

    function test_forgedSignatureReverts() public {
        _activateVerify();
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        h.verify(key, MockSig.forged(), "m");
    }

    function test_revertingVerifierFailsClosed() public {
        address p = address(new MockReverts());
        vm.expectRevert(_inactive(p));
        h.isValidAt(p, key, "", "");
    }

    function test_shortReplyFailsClosed() public {
        address p = address(new MockRaw(hex"01"));
        vm.expectRevert(_inactive(p));
        h.isValidAt(p, key, "", "");
    }

    function test_nonBooleanReplyFailsClosed() public {
        address p = address(new MockRaw(abi.encode(uint256(2))));
        vm.expectRevert(_malformed(p));
        h.isValidAt(p, key, "", "");
    }

    function test_keyStatusDecodes() public {
        _setKey(alice, true, 1, key, true);
        FailClosedPQ.KeyStatus memory s = h.keyStatus(alice);
        assertTrue(s.registered && s.possessionProven);
        assertEq(s.algorithmId, 1);
        assertEq(h.requireProvenKey(alice), key);
    }

    function test_noKeyReply() public {
        _setKey(alice, false, 0, "", false);
        assertFalse(h.keyStatus(alice).registered);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PQKeyNotProven.selector, alice));
        h.requireProvenKey(alice);
    }

    function test_unprovenOrWrongAlgorithmRejected() public {
        bytes memory err = abi.encodeWithSelector(FailClosedPQ.PQKeyNotProven.selector, alice);
        _setKey(alice, true, 1, key, false);
        vm.expectRevert(err);
        h.requireProvenKey(alice);
        _setKey(alice, true, 2, key, true);
        vm.expectRevert(err);
        h.requireProvenKey(alice);
    }

    function test_truncatedKeyStatusFailsClosed() public {
        vm.etch(FailClosedPQ.PQC_KEYSTATUS, address(new MockRaw(new bytes(96))).code);
        vm.mockCall(FailClosedPQ.PQC_KEYSTATUS, new bytes(0), new bytes(96));
        vm.expectRevert(_inactive(FailClosedPQ.PQC_KEYSTATUS));
        h.keyStatus(alice);
    }

    function test_keyStatusBadOffsetOrLengthIsMalformed() public {
        bytes[3] memory bad = [
            abi.encode(true, uint256(1), type(uint256).max, true, uint256(0)),
            abi.encode(true, uint256(1), uint256(128), true, uint256(1000)),
            abi.encode(uint256(7), uint256(1), uint256(128), true, uint256(0))
        ];
        for (uint256 i; i < bad.length; ++i) {
            vm.mockCall(FailClosedPQ.PQC_KEYSTATUS, new bytes(0), bad[i]);
            vm.expectRevert(_malformed(FailClosedPQ.PQC_KEYSTATUS));
            h.keyStatus(alice);
        }
    }
}
