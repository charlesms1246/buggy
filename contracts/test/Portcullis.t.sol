// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Portcullis} from "../src/Portcullis.sol";
import {DemoToken} from "../src/demo/DemoToken.sol";
import {MockRaw} from "./mocks/MockPrecompiles.sol";

contract PortcullisTest is Test {
    Portcullis p = new Portcullis();
    DemoToken t = new DemoToken();
    address owner = address(0xA11CE);
    address spender = address(0x5BE);

    function setUp() public {
        vm.warp(1_000_000);
        t.mint(owner, 1000);
        vm.prank(owner);
        t.approve(address(p), type(uint256).max);
    }

    function _grant(uint160 amount, uint48 ttl) internal {
        vm.prank(owner);
        p.approveForWindow(address(t), spender, amount, ttl);
    }

    function _pull(uint160 amount) internal {
        vm.prank(spender);
        p.transferFrom(owner, spender, amount, address(t));
    }

    function test_vanillaApprovalOutlivesAnyWindow() public {
        vm.prank(owner);
        t.approve(spender, type(uint256).max);
        vm.warp(block.timestamp + 365 days);
        vm.prank(spender);
        t.transferFrom(owner, spender, 1000);
        assertEq(t.balanceOf(spender), 1000);
    }

    function test_transferWithinCap() public {
        _grant(100, 60);
        _pull(60);
        (uint160 amount, uint48 expiration, uint48 nonce) = p.allowance(owner, address(t), spender);
        assertEq(amount, 40);
        assertEq(expiration, block.timestamp + 60);
        assertEq(nonce, 1);
        assertEq(t.balanceOf(spender), 60);
    }

    function test_cap() public {
        _grant(100, 60);
        _pull(100);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.InsufficientAllowance.selector, 0));
        _pull(1);
    }

    function test_expiry() public {
        _grant(100, 60);
        uint256 expiration = block.timestamp + 60;
        vm.warp(expiration);
        _pull(1);
        vm.warp(expiration + 1);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.AllowanceExpired.selector, expiration));
        _pull(1);
    }

    function test_noGrant() public {
        vm.expectRevert(abi.encodeWithSelector(Portcullis.AllowanceExpired.selector, 0));
        _pull(1);
    }

    function test_expirationBounds() public {
        uint48 nowTs = uint48(block.timestamp);
        uint48 max = p.MAX_TTL();
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.InvalidExpiration.selector, nowTs));
        p.approve(address(t), spender, 1, nowTs);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.InvalidExpiration.selector, nowTs + max + 1));
        p.approve(address(t), spender, 1, nowTs + max + 1);
        p.approve(address(t), spender, 1, nowTs + max);
    }

    function test_ttlBounds() public {
        uint48 max = p.MAX_TTL();
        vm.startPrank(owner);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.InvalidExpiration.selector, block.timestamp));
        p.approveForWindow(address(t), spender, 1, 0);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.InvalidExpiration.selector, block.timestamp + max + 1));
        p.approveForWindow(address(t), spender, 1, max + 1);
    }

    function test_lockdownOnlyTouchesCallersGrants() public {
        _grant(100, 60);
        Portcullis.TokenSpender[] memory list = new Portcullis.TokenSpender[](1);
        list[0] = Portcullis.TokenSpender(address(t), spender);
        vm.prank(address(0xBAD));
        p.lockdown(list);
        _pull(100);
    }

    function test_lockdown() public {
        _grant(100, 60);
        Portcullis.TokenSpender[] memory list = new Portcullis.TokenSpender[](1);
        list[0] = Portcullis.TokenSpender(address(t), spender);
        vm.prank(owner);
        p.lockdown(list);
        vm.expectRevert(abi.encodeWithSelector(Portcullis.AllowanceExpired.selector, 0));
        _pull(1);
    }

    function test_otherSpenderCannotUseGrant() public {
        _grant(100, 60);
        vm.prank(address(0xBAD));
        vm.expectRevert(abi.encodeWithSelector(Portcullis.AllowanceExpired.selector, 0));
        p.transferFrom(owner, address(0xBAD), 1, address(t));
    }

    function test_falseReturningTokenFails() public {
        address bad = address(0xFA15E);
        vm.etch(bad, address(new MockRaw(abi.encode(false))).code);
        vm.mockCall(bad, new bytes(0), abi.encode(false));
        vm.prank(owner);
        p.approveForWindow(bad, spender, 1, 60);
        vm.prank(spender);
        vm.expectRevert(Portcullis.TransferFailed.selector);
        p.transferFrom(owner, spender, 1, bad);
    }

    function test_codelessTokenFails() public {
        address ghost = address(0xDEAD);
        vm.prank(owner);
        p.approveForWindow(ghost, spender, 1, 60);
        vm.prank(spender);
        vm.expectRevert(Portcullis.TransferFailed.selector);
        p.transferFrom(owner, spender, 1, ghost);
    }
}
