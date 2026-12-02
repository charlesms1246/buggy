// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {Attestations} from "../src/Attestations.sol";
import {PQTestBase} from "./Base.t.sol";
import {MockSig} from "./mocks/MockPrecompiles.sol";

contract AttestationsTest is PQTestBase {
    address attester = address(0xA77);
    bytes key = MockSig.pubkey(0x02);
    Attestations reg;
    address target;
    bytes32 report = keccak256("report");

    function setUp() public {
        _activateVerify();
        _setKey(attester, true, 1, key, true);
        reg = new Attestations();
        target = address(new Attestations());
    }

    function _sign(bool passed) internal view returns (bytes memory) {
        return MockSig.sign(key, reg.attestMessage(target, report, passed, reg.nonces(attester)));
    }

    function test_messageLayout() public view {
        bytes memory expected = abi.encode(
            keccak256("BUGGY_ATTEST_V1"), block.chainid, address(reg), target, target.codehash, report, true, uint256(0)
        );
        assertEq(reg.attestMessage(target, report, true, 0), expected);
    }

    function test_attest() public {
        bytes memory sig = _sign(true);
        vm.expectEmit();
        emit Attestations.Attested(0, target, attester, target.codehash, report, true);
        vm.prank(attester);
        reg.attest(target, report, true, sig);

        Attestations.Record memory r = reg.latest(target, attester);
        assertEq(r.target, target);
        assertEq(r.codehash, target.codehash);
        assertEq(r.reportHash, report);
        assertTrue(r.passed);
        assertEq(r.attester, attester);
        assertEq(r.timestamp, block.timestamp);
        assertEq(reg.count(), 1);
        assertEq(reg.nonces(attester), 1);
        assertEq(reg.getRecord(0).reportHash, report);
    }

    function test_replayRejected() public {
        bytes memory sig = _sign(true);
        vm.startPrank(attester);
        reg.attest(target, report, true, sig);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        reg.attest(target, report, true, sig);
    }

    function test_flippedVerdictRejected() public {
        bytes memory sig = _sign(false);
        vm.prank(attester);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        reg.attest(target, report, true, sig);
    }

    function test_changedCodeRejected() public {
        bytes memory sig = _sign(true);
        vm.etch(target, hex"00");
        vm.prank(attester);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        reg.attest(target, report, true, sig);
    }

    function test_senderWithoutKeyRejected() public {
        bytes memory sig = _sign(true);
        address other = address(0xBAD);
        _setKey(other, false, 0, "", false);
        vm.prank(other);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PQKeyNotProven.selector, other));
        reg.attest(target, report, true, sig);
    }

    function test_codelessTargetRejected() public {
        address ghost = address(0xDEAD);
        bytes memory sig = MockSig.sign(key, reg.attestMessage(ghost, report, true, 0));
        vm.prank(attester);
        vm.expectRevert(abi.encodeWithSelector(Attestations.NotAContract.selector, ghost));
        reg.attest(ghost, report, true, sig);
    }

    function test_wrongChainRejected() public {
        bytes memory sig = _sign(true);
        vm.chainId(block.chainid + 1);
        vm.prank(attester);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        reg.attest(target, report, true, sig);
    }

    function test_wrongRegistryRejected() public {
        bytes memory sig = _sign(true);
        Attestations other = new Attestations();
        vm.prank(attester);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        other.attest(target, report, true, sig);
    }

    function test_unprovenKeyRejected() public {
        bytes memory sig = _sign(true);
        _setKey(attester, true, 1, key, false);
        vm.prank(attester);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PQKeyNotProven.selector, attester));
        reg.attest(target, report, true, sig);
    }

    function test_noAttestation() public {
        vm.expectRevert(abi.encodeWithSelector(Attestations.NoAttestation.selector, target, attester));
        reg.latest(target, attester);
    }
}

contract AttestationsMainnetProfileTest is PQTestBase {
    function test_attestFailsClosed() public {
        Attestations reg = new Attestations();
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, FailClosedPQ.PQC_KEYSTATUS));
        reg.attest(address(reg), bytes32(0), true, MockSig.forged());
        assertEq(reg.count(), 0);
    }
}
