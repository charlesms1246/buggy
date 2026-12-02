// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {FailClosedPQ} from "../src/FailClosedPQ.sol";
import {CapabilityProbe, Capabilities} from "../src/CapabilityProbe.sol";
import {PQTestBase} from "./Base.t.sol";
import {MockPrism, MockAIRisk, MockAIAnomaly, MockAlwaysTrue} from "./mocks/MockPrecompiles.sol";

contract CapabilityProbeTest is PQTestBase {
    CapabilityProbe p = new CapabilityProbe();

    function test_nothingActive() public {
        (bool v, bool k, bool prism, bool risk, bool anomaly) = p.probe();
        assertFalse(v || k || prism || risk || anomaly);
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, FailClosedPQ.PQC_VERIFY));
        p.requirePQ();
    }

    function test_testnetSet() public {
        _activateVerify();
        _setKey(address(p), false, 0, "", false);
        vm.etch(Capabilities.PRISM, address(new MockPrism()).code);
        (bool v, bool k, bool prism, bool risk, bool anomaly) = p.probe();
        assertTrue(v && k && prism);
        assertFalse(risk || anomaly);
        p.requirePQ();
    }

    function test_aiPairDetectedWhenPresent() public {
        vm.etch(Capabilities.AI_RISK, address(new MockAIRisk()).code);
        vm.etch(Capabilities.AI_ANOMALY, address(new MockAIAnomaly()).code);
        (,,, bool risk, bool anomaly) = p.probe();
        assertTrue(risk && anomaly);
    }

    function test_alwaysTrueStubIsNotAVerifier() public {
        vm.etch(FailClosedPQ.PQC_VERIFY, address(new MockAlwaysTrue()).code);
        (bool v,,,,) = p.probe();
        assertFalse(v);
    }

    function test_requirePQNeedsKeyStatusToo() public {
        _activateVerify();
        vm.expectRevert(abi.encodeWithSelector(FailClosedPQ.PrecompileInactive.selector, FailClosedPQ.PQC_KEYSTATUS));
        p.requirePQ();
    }
}
