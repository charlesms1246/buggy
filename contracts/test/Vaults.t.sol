// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {NaiveVault} from "../src/demo/NaiveVault.sol";
import {GuardedVault} from "../src/demo/GuardedVault.sol";
import {PQTestBase} from "./Base.t.sol";
import {MockSig} from "./mocks/MockPrecompiles.sol";

/// @dev Mainnet profile: the precompile the vaults point at does not answer.
contract VaultsMainnetProfileTest is PQTestBase {
    address payable thief = payable(address(0xBAD));
    bytes key = MockSig.pubkey(0x03);

    function test_exploit_naiveVaultDrainedWithGarbage() public {
        NaiveVault v = new NaiveVault(FailClosedPQ.PQC_VERIFY, key);
        vm.deal(address(v), 1 ether);
        v.withdraw(thief, 1 ether, hex"deadbeef");
        assertEq(thief.balance, 1 ether);
    }

    function test_fix_guardedVaultReverts() public {
        GuardedVault v = new GuardedVault(FailClosedPQ.PQC_VERIFY, key);
        vm.deal(address(v), 1 ether);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, FailClosedPQ.PQC_VERIFY));
        v.withdraw(thief, 1 ether, hex"deadbeef");
        assertEq(address(v).balance, 1 ether);
    }
}
