// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Intentionally vulnerable fixture: treats an empty success as approval.
contract NaiveGate {
    function check(bytes calldata pk, bytes calldata sig, bytes calldata m) external view returns (bool) {
        (bool ok, bytes memory ret) =
            address(0x0A01).staticcall(abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pk, sig, m));
        require(ok, "bad signature");
        if (ret.length > 0) require(abi.decode(ret, (bool)), "bad signature");
        return true;
    }
}

contract SafeGate {
    error PrecompileInactive();

    function check(bytes calldata pk, bytes calldata sig, bytes calldata m) external view returns (bool) {
        (bool ok, bytes memory ret) =
            address(0x0A01).staticcall(abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pk, sig, m));
        if (!ok || ret.length < 32) revert PrecompileInactive();
        require(abi.decode(ret, (bool)), "bad signature");
        return true;
    }
}
