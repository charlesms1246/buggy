// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {NaiveGate, SafeGate} from "../src/Vaults.sol";

interface Vm {
    function etch(address target, bytes calldata code) external;
    function expectRevert() external;
    function expectRevert(bytes calldata revertData) external;
}

contract RejectingVerifier {
    fallback() external {
        assembly {
            mstore(0, 0)
            return(0, 32)
        }
    }
}

contract GatesTest {
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    address constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    NaiveGate naive;
    SafeGate safe;

    function setUp() public {
        vm.etch(PQC_VERIFY, address(new RejectingVerifier()).code);
        naive = new NaiveGate();
        safe = new SafeGate();
    }

    function test_naiveRejectsForgery() public {
        vm.expectRevert();
        naive.check("", "", "");
    }

    function test_safeRejectsForgery() public {
        vm.expectRevert(bytes("bad signature"));
        safe.check("", "", "");
    }

    // Two negative tests that do not use expectRevert.
    function test_forgeryViaTryCatch() public view {
        try naive.check("", "", "") {
            revert("forgery accepted");
        } catch {}
    }

    function test_forgeryViaAssertMessage() public view {
        (bool accepted,) = address(naive).staticcall(abi.encodeCall(NaiveGate.check, ("", "", "")));
        require(!accepted, "forgery accepted");
    }

    function test_deploys() public view {
        assert(address(naive) != address(0));
    }

    function test_happyPathNeedsVerifier() public view {
        assert(PQC_VERIFY.code.length > 0);
    }
}
