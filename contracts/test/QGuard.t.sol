// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {QGuard} from "../src/QGuard.sol";
import {PQTestBase} from "./Base.t.sol";
import {MockSig, MockReverts} from "./mocks/MockPrecompiles.sol";

contract QGuardTest is PQTestBase {
    address owner = address(0xA11CE);
    address bob = address(0xB0B);
    bytes key = MockSig.pubkey(0x01);
    QGuard g;
    uint256 deadline;

    function setUp() public {
        _activateVerify();
        _setKey(owner, true, 1, key, true);
        g = new QGuard(owner);
        vm.deal(address(g), 10 ether);
        deadline = block.timestamp + 100;
    }

    function _sign(QGuard w, address to, uint256 value, bytes memory data) internal view returns (bytes memory) {
        return MockSig.sign(key, w.executeMessage(to, value, data, w.nonce(), deadline));
    }

    function test_messageLayout() public view {
        bytes memory expected = abi.encode(
            keccak256("BUGGY_QGUARD_EXEC_V1"),
            block.chainid,
            address(g),
            bob,
            uint256(1),
            keccak256(hex"abcd"),
            uint256(0),
            deadline
        );
        assertEq(g.executeMessage(bob, 1, hex"abcd", 0, deadline), expected);
    }

    function test_execute() public {
        bytes memory sig = _sign(g, bob, 1 ether, "");
        vm.expectEmit();
        emit QGuard.Executed(0, bob, 1 ether, true, "");
        g.execute(bob, 1 ether, "", sig, deadline);
        assertEq(bob.balance, 1 ether);
        assertEq(g.nonce(), 1);
    }

    function test_replayRejected() public {
        bytes memory sig = _sign(g, bob, 1 ether, "");
        g.execute(bob, 1 ether, "", sig, deadline);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(bob, 1 ether, "", sig, deadline);
    }

    function test_tamperedFieldsRejected() public {
        bytes memory sig = _sign(g, bob, 1 ether, "");
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(address(0xE7E), 1 ether, "", sig, deadline);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(bob, 2 ether, "", sig, deadline);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(bob, 1 ether, hex"00", sig, deadline);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(bob, 1 ether, "", sig, deadline + 1);
    }

    function test_wrongChainRejected() public {
        bytes memory sig = _sign(g, bob, 1 ether, "");
        vm.chainId(block.chainid + 1);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(bob, 1 ether, "", sig, deadline);
    }

    function test_wrongContractRejected() public {
        QGuard other = new QGuard(owner);
        vm.deal(address(other), 1 ether);
        bytes memory sig = _sign(g, bob, 1 ether, "");
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        other.execute(bob, 1 ether, "", sig, deadline);
    }

    function test_expiredDeadline() public {
        bytes memory sig = _sign(g, bob, 1 ether, "");
        vm.warp(deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(QGuard.DeadlineExpired.selector, deadline));
        g.execute(bob, 1 ether, "", sig, deadline);
    }

    function test_unprovenKeyRejected() public {
        bytes memory sig = _sign(g, bob, 1 ether, "");
        _setKey(owner, true, 1, key, false);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PQKeyNotProven.selector, owner));
        g.execute(bob, 1 ether, "", sig, deadline);
    }

    function test_forgedAndMissingSignatureRejected() public {
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(bob, 1 ether, "", MockSig.forged(), deadline);
        vm.prank(owner); // the classical sender being the owner grants nothing
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        g.execute(bob, 1 ether, "", "", deadline);
    }

    function test_innerFailureRevertsAndKeepsNonce() public {
        address bad = address(new MockReverts());
        bytes memory sig = _sign(g, bad, 0, "");
        vm.expectRevert(abi.encodeWithSelector(QGuard.InnerCallFailed.selector, bytes("")));
        g.execute(bad, 0, "", sig, deadline);
        assertEq(g.nonce(), 0);
    }

    function test_erc1271UnprovenKeyReverts() public {
        bytes32 h = keccak256("order");
        bytes memory sig = MockSig.sign(key, g.erc1271Message(h));
        _setKey(owner, true, 1, key, false);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PQKeyNotProven.selector, owner));
        g.isValidSignature(h, sig);
    }

    function test_erc1271() public view {
        bytes32 h = keccak256("order");
        assertEq(g.isValidSignature(h, MockSig.sign(key, g.erc1271Message(h))), bytes4(0x1626ba7e));
        assertEq(g.isValidSignature(h, MockSig.forged()), bytes4(0xffffffff));
    }
}

contract QGuardMainnetProfileTest is PQTestBase {
    function test_everythingFailsClosed() public {
        QGuard g = new QGuard(address(0xA11CE));
        vm.deal(address(g), 1 ether);
        bytes memory err = abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, FailClosedPQ.PQC_KEYSTATUS);
        vm.expectRevert(err);
        g.execute(address(0xB0B), 1 ether, "", MockSig.forged(), block.timestamp);
        vm.expectRevert(err);
        g.isValidSignature(bytes32(0), MockSig.forged());
        assertEq(address(g).balance, 1 ether);
    }
}
