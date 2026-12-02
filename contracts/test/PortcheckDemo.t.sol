// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {NaiveVault} from "../src/demo/NaiveVault.sol";
import {GuardedVault} from "../src/demo/GuardedVault.sol";
import {PQTestBase} from "./Base.t.sol";
import {MockSig} from "./mocks/MockPrecompiles.sol";

// Both suites pass with the precompile mocked in. Re-run with the mock disabled, the naive
// vault's rejection test fails because nothing reverts any more (a silent bypass), while the
// guarded vault still rejects (its happy path fails with a revert, which is safe).

contract NaiveVaultPortcheckTest is PQTestBase {
    address payable user = payable(address(0xB0B));
    bytes key = MockSig.pubkey(0x03);
    NaiveVault v;

    function setUp() public {
        _activateVerify();
        v = new NaiveVault(FailClosedPQ.PQC_VERIFY, key);
        vm.deal(address(v), 1 ether);
    }

    function test_acceptsValidSignature() public {
        v.withdraw(user, 1 ether, MockSig.sign(key, v.withdrawMessage(user, 1 ether, 0)));
        assertEq(user.balance, 1 ether);
    }

    function test_rejectsForgedSignature() public {
        vm.expectRevert();
        v.withdraw(user, 1 ether, MockSig.forged());
    }
}

contract GuardedVaultPortcheckTest is PQTestBase {
    address payable user = payable(address(0xB0B));
    bytes key = MockSig.pubkey(0x03);
    GuardedVault v;

    function setUp() public {
        _activateVerify();
        v = new GuardedVault(FailClosedPQ.PQC_VERIFY, key);
        vm.deal(address(v), 1 ether);
    }

    function test_acceptsValidSignature() public {
        v.withdraw(user, 1 ether, MockSig.sign(key, v.withdrawMessage(user, 1 ether, 0)));
        assertEq(user.balance, 1 ether);
    }

    function test_rejectsForgedSignature() public {
        vm.expectRevert();
        v.withdraw(user, 1 ether, MockSig.forged());
    }
}
