// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title FailClosedPQ
/// @notice Guarded access to the post-quantum precompiles. A call to a precompile that is not
///         active on the current chain succeeds with empty returndata, so `ok` alone proves
///         nothing. Every wrapper here reverts unless a complete, well-formed reply comes back.
library FailClosedPQ {
    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEYSTATUS = 0x0000000000000000000000000000000000000a02;
    uint8 internal constant ALG_MLDSA87 = 1;

    struct KeyStatus {
        bool registered;
        uint8 algorithmId;
        bytes pubkey;
        bool possessionProven;
    }

    error PrecompileInactive(address precompile);
    error MalformedReturn(address precompile);
    error PQSignatureInvalid();
    error PQKeyNotProven(address account);

    /// @dev The only place the pqcVerify calldata layout is defined.
    function encodeVerify(bytes memory pubkey, bytes memory signature, bytes memory message)
        internal
        pure
        returns (bytes memory)
    {
        return abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pubkey, signature, message);
    }

    /// @notice Verification result from `precompile`. Reverts if it gives no usable answer.
    function isValidAt(address precompile, bytes memory pubkey, bytes memory signature, bytes memory message)
        internal
        view
        returns (bool)
    {
        (bool ok, bytes memory ret) = precompile.staticcall(encodeVerify(pubkey, signature, message));
        if (!ok || ret.length < 32) revert PrecompileInactive(precompile);
        uint256 word = _word(ret, 0);
        if (word > 1) revert MalformedReturn(precompile);
        return word == 1;
    }

    /// @notice Reverts unless `precompile` positively confirms the signature.
    function verifyAt(address precompile, bytes memory pubkey, bytes memory signature, bytes memory message)
        internal
        view
    {
        if (!isValidAt(precompile, pubkey, signature, message)) revert PQSignatureInvalid();
    }

    function isValid(bytes memory pubkey, bytes memory signature, bytes memory message) internal view returns (bool) {
        return isValidAt(PQC_VERIFY, pubkey, signature, message);
    }

    function verify(bytes memory pubkey, bytes memory signature, bytes memory message) internal view {
        verifyAt(PQC_VERIFY, pubkey, signature, message);
    }

    function keyStatus(address account) internal view returns (KeyStatus memory s) {
        (bool ok, bytes memory ret) =
            PQC_KEYSTATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", account));
        // Four head words plus the length word of the (possibly empty) pubkey.
        if (!ok || ret.length < 160) revert PrecompileInactive(PQC_KEYSTATUS);
        uint256 offset = _word(ret, 2);
        if (
            _word(ret, 0) > 1 || _word(ret, 1) > type(uint8).max || _word(ret, 3) > 1 || offset > ret.length - 32
                || _word(ret, offset / 32) > ret.length - 32 - offset || offset % 32 != 0
        ) revert MalformedReturn(PQC_KEYSTATUS);
        (s.registered, s.algorithmId, s.pubkey, s.possessionProven) = abi.decode(ret, (bool, uint8, bytes, bool));
    }

    /// @notice The account's ML-DSA-87 public key, only if registered with proof of possession.
    function requireProvenKey(address account) internal view returns (bytes memory) {
        KeyStatus memory s = keyStatus(account);
        if (!s.registered || s.algorithmId != ALG_MLDSA87 || !s.possessionProven) revert PQKeyNotProven(account);
        return s.pubkey;
    }

    function _word(bytes memory data, uint256 index) private pure returns (uint256 w) {
        assembly {
            w := mload(add(add(data, 32), mul(index, 32)))
        }
    }
}
