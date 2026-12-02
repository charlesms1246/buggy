// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {Attestations} from "../src/Attestations.sol";
import {Portcullis} from "../src/Portcullis.sol";
import {QGuard} from "../src/QGuard.sol";
import {GuardedVault} from "../src/demo/GuardedVault.sol";
import {DemoToken} from "../src/demo/DemoToken.sol";
import {PQTestBase} from "./Base.t.sol";
import {MockSig, MockRaw} from "./mocks/MockPrecompiles.sol";

/// @dev On being paid, immediately replays the withdrawal that paid it and records the refusal.
contract ReentrantReceiver {
    GuardedVault private _vault;
    uint256 private _amount;
    bytes private _signature;
    uint256 public payments;
    bytes4 public reentryError;

    function attack(GuardedVault vault, uint256 amount, bytes memory signature) external {
        _vault = vault;
        _amount = amount;
        _signature = signature;
        vault.withdraw(payable(address(this)), amount, signature);
    }

    receive() external payable {
        if (++payments > 1) return;
        try _vault.withdraw(payable(address(this)), _amount, _signature) {}
        catch (bytes memory err) {
            reentryError = bytes4(err);
        }
    }
}

contract AuditRegressionTest is PQTestBase {
    address owner = address(0xA11CE);
    address attacker = address(0xBAD);
    address spender = address(0x5BE);
    bytes ownerKey = MockSig.pubkey(0x01);
    bytes attackerKey = MockSig.pubkey(0x02);

    function setUp() public {
        _activateVerify();
        _setKey(owner, true, 1, ownerKey, true);
        _setKey(attacker, true, 1, attackerKey, true);
    }

    function _grant(Portcullis p, address token, uint160 amount) internal {
        vm.prank(owner);
        p.approveForWindow(token, spender, amount, 60);
    }

    function test_audit1_guardedVaultReentrantReplayRejected() public {
        GuardedVault v = new GuardedVault(FailClosedPQ.PQC_VERIFY, ownerKey);
        vm.deal(address(v), 2 ether);
        ReentrantReceiver r = new ReentrantReceiver();

        r.attack(v, 1 ether, MockSig.sign(ownerKey, v.withdrawMessage(address(r), 1 ether, 0)));

        assertEq(r.reentryError(), FailClosedPQ.PQSignatureInvalid.selector);
        assertEq(r.payments(), 1);
        assertEq(address(r).balance, 1 ether);
        assertEq(address(v).balance, 1 ether);
        assertEq(v.nonce(), 1);
    }

    function test_audit2_lockdownCannotTouchAnotherOwnersGrant() public {
        Portcullis p = new Portcullis();
        DemoToken t = new DemoToken();
        _grant(p, address(t), 100);

        Portcullis.TokenSpender[] memory list = new Portcullis.TokenSpender[](1);
        list[0] = Portcullis.TokenSpender(address(t), spender);
        vm.prank(attacker);
        p.lockdown(list);

        (uint160 amount, uint48 expiration, uint48 nonce) = p.allowance(owner, address(t), spender);
        assertEq(amount, 100);
        assertEq(expiration, block.timestamp + 60);
        assertEq(nonce, 1);
    }

    function test_audit2_approveCannotTouchAnotherOwnersGrant() public {
        Portcullis p = new Portcullis();
        DemoToken t = new DemoToken();
        _grant(p, address(t), 100);
        uint48 granted = uint48(block.timestamp) + 60;

        vm.warp(block.timestamp + 1);
        vm.startPrank(attacker);
        p.approve(address(t), spender, type(uint160).max, uint48(block.timestamp) + 60);
        p.approveForWindow(address(t), spender, type(uint160).max, 90);
        vm.stopPrank();

        (uint160 amount, uint48 expiration, uint48 nonce) = p.allowance(owner, address(t), spender);
        assertEq(amount, 100);
        assertEq(expiration, granted);
        assertEq(nonce, 1);
        (amount, expiration, nonce) = p.allowance(attacker, address(t), spender);
        assertEq(amount, type(uint160).max);
        assertEq(expiration, block.timestamp + 90);
        assertEq(nonce, 2);

        vm.prank(spender);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.InsufficientAllowance.selector, 100));
        p.transferFrom(owner, spender, 101, address(t));
    }

    function test_audit3_overCapRevertsInsufficientAllowanceNotOverflow() public {
        Portcullis p = new Portcullis();
        DemoToken t = new DemoToken();
        _grant(p, address(t), 100);
        bytes memory err = abi.encodeWithSelector(Portcullis.InsufficientAllowance.selector, 100);

        vm.startPrank(spender);
        vm.expectRevert(err);
        p.transferFrom(owner, spender, 101, address(t));
        vm.expectRevert(err);
        p.transferFrom(owner, spender, type(uint160).max, address(t));
        vm.stopPrank();

        (uint160 amount,,) = p.allowance(owner, address(t), spender);
        assertEq(amount, 100);
    }

    function test_audit4_falseReturningTokenRevertsAndKeepsAllowance() public {
        Portcullis p = new Portcullis();
        address token = address(new MockRaw(abi.encode(false)));
        _grant(p, token, 100);

        vm.prank(spender);
        vm.expectRevert(Portcullis.TransferFailed.selector);
        p.transferFrom(owner, spender, 1, token);

        (uint160 amount,,) = p.allowance(owner, token, spender);
        assertEq(amount, 100);
    }

    function test_audit4_codelessTokenRevertsAndKeepsAllowance() public {
        Portcullis p = new Portcullis();
        address token = address(0xDEAD);
        _grant(p, token, 100);

        vm.prank(spender);
        vm.expectRevert(Portcullis.TransferFailed.selector);
        p.transferFrom(owner, spender, 1, token);

        (uint160 amount,,) = p.allowance(owner, token, spender);
        assertEq(amount, 100);
    }

    /// @dev The signed bytes do not name the attester; the binding is the sender's own proven key.
    function test_audit5_frontRunnerCannotUseAnotherAttestersSignature() public {
        Attestations reg = new Attestations();
        address target = address(new DemoToken());
        bytes32 report = keccak256("report");
        bytes memory sig = MockSig.sign(ownerKey, reg.attestMessage(target, report, true, 0));

        vm.prank(attacker);
        vm.expectRevert(FailClosedPQ.PQSignatureInvalid.selector);
        reg.attest(target, report, true, sig);

        vm.prank(owner);
        reg.attest(target, report, true, sig);
        assertEq(reg.latest(target, owner).attester, owner);
        assertEq(reg.count(), 1);
    }
}

/// @dev No precompiles mocked.
contract AuditRegressionNoPrecompileTest is PQTestBase {
    function test_audit7_erc1271RevertsWithoutPrecompiles() public {
        QGuard g = new QGuard(address(0xA11CE));
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, FailClosedPQ.PQC_KEYSTATUS));
        g.isValidSignature(bytes32(0), MockSig.forged());
    }

    function test_audit7_erc1271RevertsWithKeyStatusButNoVerifier() public {
        address owner = address(0xA11CE);
        _setKey(owner, true, 1, MockSig.pubkey(0x01), true);
        QGuard g = new QGuard(owner);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, FailClosedPQ.PQC_VERIFY));
        g.isValidSignature(bytes32(0), MockSig.forged());
    }
}
