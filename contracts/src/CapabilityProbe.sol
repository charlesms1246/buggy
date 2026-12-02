// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "./FailClosedPQ.sol";

/// @notice Detects which custom precompiles really answer on the current chain. A precompile
///         counts as active only if it returns well-formed output; `ok` is never enough.
library Capabilities {
    address internal constant AI_RISK = 0x0000000000000000000000000000000000000B01;
    address internal constant AI_ANOMALY = 0x0000000000000000000000000000000000000B02;
    address internal constant PRISM = 0x0000000000000000000000000000000000000C01;

    /// @dev Probes with a correctly sized all-zero key and signature, which must be rejected.
    ///      A reply of `true` means whatever sits there is not a verifier.
    function pqcVerifyActive() internal view returns (bool) {
        bytes memory input = FailClosedPQ.encodeVerify(new bytes(2592), new bytes(4627), "probe");
        (bool ok, bytes memory ret) = FailClosedPQ.PQC_VERIFY.staticcall(input);
        return ok && ret.length == 32 && abi.decode(ret, (uint256)) == 0;
    }

    function pqcKeyStatusActive() internal view returns (bool) {
        (bool ok, bytes memory ret) =
            FailClosedPQ.PQC_KEYSTATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", address(this)));
        if (!ok || ret.length < 160) return false;
        (uint256 registered, uint256 alg, uint256 offset, uint256 proven) =
            abi.decode(ret, (uint256, uint256, uint256, uint256));
        return registered <= 1 && alg <= type(uint8).max && offset == 128 && proven <= 1;
    }

    function prismActive() internal view returns (bool) {
        (bool ok, bytes memory ret) = PRISM.staticcall(abi.encodeWithSignature("rlConsensusParams()"));
        return ok && ret.length == 128;
    }

    function aiRiskActive() internal view returns (bool) {
        (bool ok, bytes memory ret) = AI_RISK.staticcall(abi.encodeWithSignature("aiRiskScore(bytes)", bytes("probe")));
        if (!ok || ret.length != 64) return false;
        (uint256 score, uint256 level) = abi.decode(ret, (uint256, uint256));
        return score <= 10_000 && level <= 4;
    }

    function aiAnomalyActive() internal view returns (bool) {
        (bool ok, bytes memory ret) =
            AI_ANOMALY.staticcall(abi.encodeWithSignature("aiAnomalyCheck(address,uint256)", address(this), 0));
        if (!ok || ret.length != 64) return false;
        (, uint256 flagged) = abi.decode(ret, (uint256, uint256));
        return flagged <= 1;
    }

    /// @notice Reverts unless both post-quantum precompiles are active.
    function requirePQ() internal view {
        if (!pqcVerifyActive()) revert FailClosedPQ.PrecompileInactive(FailClosedPQ.PQC_VERIFY);
        if (!pqcKeyStatusActive()) revert FailClosedPQ.PrecompileInactive(FailClosedPQ.PQC_KEYSTATUS);
    }
}

contract CapabilityProbe {
    function probe()
        external
        view
        returns (bool pqcVerify, bool pqcKeyStatus, bool prism, bool aiRisk, bool aiAnomaly)
    {
        return (
            Capabilities.pqcVerifyActive(),
            Capabilities.pqcKeyStatusActive(),
            Capabilities.prismActive(),
            Capabilities.aiRiskActive(),
            Capabilities.aiAnomalyActive()
        );
    }

    function requirePQ() external view {
        Capabilities.requirePQ();
    }
}
