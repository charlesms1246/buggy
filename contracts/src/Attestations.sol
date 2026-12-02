// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "./FailClosedPQ.sol";

/// @notice Registry of check reports, each signed with the attester's ML-DSA-87 key and verified
///         on-chain. Anyone with a proven key may attest, so consumers must choose whom to trust
///         and compare the recorded codehash with the target's current one.
contract Attestations {
    bytes32 public constant ATTEST_TYPEHASH = keccak256("BUGGY_ATTEST_V1");

    struct Record {
        address target;
        bytes32 codehash;
        bytes32 reportHash;
        bool passed;
        address attester;
        uint64 timestamp;
    }

    Record[] private _records;
    mapping(address attester => uint256) public nonces;
    mapping(address target => mapping(address attester => uint256)) private _latest; // id + 1

    event Attested(
        uint256 indexed id,
        address indexed target,
        address indexed attester,
        bytes32 codehash,
        bytes32 reportHash,
        bool passed
    );

    error NoAttestation(address target, address attester);
    error NotAContract(address target);

    /// @notice The exact bytes the attester signs.
    function attestMessage(address target, bytes32 reportHash, bool passed, uint256 attesterNonce)
        public
        view
        returns (bytes memory)
    {
        return abi.encode(
            ATTEST_TYPEHASH, block.chainid, address(this), target, target.codehash, reportHash, passed, attesterNonce
        );
    }

    function attest(address target, bytes32 reportHash, bool passed, bytes calldata mldsaSig)
        external
        returns (uint256 id)
    {
        if (target.code.length == 0) revert NotAContract(target);
        bytes memory pubkey = FailClosedPQ.requireProvenKey(msg.sender);
        FailClosedPQ.verify(pubkey, mldsaSig, attestMessage(target, reportHash, passed, nonces[msg.sender]++));

        id = _records.length;
        _records.push(Record(target, target.codehash, reportHash, passed, msg.sender, uint64(block.timestamp)));
        _latest[target][msg.sender] = id + 1;
        emit Attested(id, target, msg.sender, target.codehash, reportHash, passed);
    }

    function count() external view returns (uint256) {
        return _records.length;
    }

    function getRecord(uint256 id) external view returns (Record memory) {
        return _records[id];
    }

    function latest(address target, address attester) external view returns (Record memory) {
        uint256 idPlusOne = _latest[target][attester];
        if (idPlusOne == 0) revert NoAttestation(target, attester);
        return _records[idPlusOne - 1];
    }
}
