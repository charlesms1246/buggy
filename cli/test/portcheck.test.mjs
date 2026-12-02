import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { keccak256 } from "viem";
import { classifyCall, probeNetwork } from "../dist/probe.js";
import { rewriteSource, vmNames } from "../dist/profile.js";
import { canonicalJson, writeReport } from "../dist/report.js";
import { classify, compare, exitCode, runProfiles, summarize } from "../dist/runner.js";
import { isMultiRepo, scanAggregate, scanSource, stripComments } from "../dist/scan.js";

const fixture = fileURLToPath(new URL("./fixture", import.meta.url));
const cli = fileURLToPath(new URL("../dist/index.js", import.meta.url));
const ok = { status: "Success", reason: null };
const fail = (reason) => ({ status: "Failure", reason });
const word = (n) => "0x" + "00".repeat(n);

test("probe: empty success is inactive, never active", () => {
  assert.equal(classifyCall("pqcVerify", { result: "0x" }).status, "inactive");
  assert.equal(classifyCall("pqcVerify", { result: word(32) }).status, "active");
  assert.equal(classifyCall("pqcKeyStatus", { result: word(32) }).status, "malformed");
});

test("probe: only the precompile's own error proves it is active", () => {
  const own = { error: { code: -32603, message: "0x0000000000000000000000000000000000000901: unknown method selector" } };
  assert.equal(classifyCall("crossVmBridge", own).status, "active");
  assert.equal(classifyCall("crossVmBridge", { error: { code: -32005, message: "rate limited" } }).status, "unknown");
});

test("probe: transport failures stay unknown and a wrong chain is refused", async () => {
  const rpc = async (method) => {
    if (method === "eth_chainId") return { result: "0x2649" };
    if (method === "eth_call") throw new Error("offline");
    return { error: { code: -32601, message: "no such method" } };
  };
  const result = await probeNetwork("mainnet", rpc);
  assert.ok(result.precompiles.every((p) => p.status === "unknown"));
  assert.equal(result.qorNamespace, "absent");
  await assert.rejects(probeNetwork("testnet", rpc), /chain id/);
});

test("classification", () => {
  assert.equal(classify(ok, ok), "PASS_BOTH");
  assert.equal(classify(ok, fail("next call did not revert as expected")), "SILENT_BYPASS");
  assert.equal(classify(ok, fail("Error != expected error: PrecompileInactive() != bad signature")), "FAIL_CLOSED");
  assert.equal(classify(ok, fail("EvmError: Revert")), "FAIL_CLOSED");
  assert.equal(classify(ok, fail("setUp: PrecompileInactive(0x0a01)")), "FAIL_CLOSED");
  assert.equal(classify(ok, fail("forgery accepted")), "DIVERGED");
  assert.equal(classify(ok, fail("ForgeryAccepted()")), "DIVERGED");
  assert.equal(classify(ok, fail("assertion failed: 1 != 2")), "DIVERGED");
  assert.equal(classify(fail("x"), ok), "TESTNET_FAIL");
});

test("a mismatched expectRevert counts as fail-closed only when the precompile is what failed", () => {
  // The gate let the call through and an empty vault reverted later: that is not a refusal.
  assert.equal(classify(ok, fail("Error != expected error: send failed != BadSignature()")), "DIVERGED");
  assert.equal(classify(ok, fail("setUp: Error != expected error: send failed != BadSignature()")), "DIVERGED");
  assert.equal(
    classify(ok, fail("Error != expected error: PrecompileInactive(0x0000000000000000000000000000000000000a01) != BadSignature()")),
    "FAIL_CLOSED",
  );
  assert.equal(classify(ok, fail("Error != expected error: MalformedReturn(0x0a01) != BadSignature()")), "FAIL_CLOSED");
  assert.equal(classify(ok, fail("Error != expected error: send failed\nmore detail != BadSignature()")), "DIVERGED");
});

test("a setUp revert on mainnet fails the whole suite closed", () => {
  const testnet = new Map([["S", new Map([["test_a()", ok]])]]);
  const mainnet = new Map([["S", new Map([["setUp()", fail("PrecompileInactive()")]])]]);
  const rows = compare(testnet, mainnet);
  assert.equal(rows[0].classification, "FAIL_CLOSED");
  assert.equal(exitCode({ summary: summarize(rows), profiled: true }), 0);
  assert.equal(exitCode({ summary: summarize(rows), profiled: false }), 2);
});

test("rewrite redirects mock cheatcodes and declared vm aliases", () => {
  const src = "pragma solidity ^0.8.24;\nVm constant cheat = Vm(a);\nfunction f() { vm.etch(a, b); cheat . mockCall(a, b, c); my.vm.etch(a,b); }";
  const out = rewriteSource(src, "./P.sol", vmNames([src]));
  assert.equal(out.rewrites, 2);
  assert.match(out.source, /\^0\.8\.24;\nimport \{PortcheckProfile\} from "\.\/P\.sol";/);
  assert.match(out.source, /PortcheckProfile\.mockCall\(a, b, c\)/);
});

test("end to end: the fixture shows a silent bypass and a fail-closed gate", () => {
  const run = runProfiles(fixture);
  const verdict = Object.fromEntries(run.tests.map((t) => [t.name, t.classification]));
  assert.deepEqual(verdict, {
    "test_deploys()": "PASS_BOTH",
    "test_happyPathNeedsVerifier()": "DIVERGED",
    "test_forgeryViaAssertMessage()": "DIVERGED",
    "test_forgeryViaTryCatch()": "DIVERGED",
    "test_naiveRejectsForgery()": "SILENT_BYPASS",
    "test_safeRejectsForgery()": "FAIL_CLOSED",
  });
  assert.equal(run.rewrites, 1);
  assert.equal(run.profiled, true);
  assert.equal(spawnSync("node", [cli, "test", fixture]).status, 1);
});

test("report is reproducible and its hash covers the written bytes", () => {
  const dir = mkdtempSync(join(tmpdir(), "portcheck-test-"));
  const a = writeReport(fixture, join(dir, "a.json"), { matchContract: "GatesTest" });
  const b = writeReport(fixture, join(dir, "b.json"), { matchContract: "GatesTest" });
  assert.equal(a.reportHash, b.reportHash);
  assert.equal(keccak256(readFileSync(a.path)), a.reportHash);
  assert.equal(a.report.passed, false);
  rmSync(dir, { recursive: true });
});

test("a run that disables no precompile mock is never a pass", () => {
  const dir = mkdtempSync(join(tmpdir(), "portcheck-vacuous-"));
  mkdirSync(join(dir, "test"));
  writeFileSync(join(dir, "foundry.toml"), "[profile.default]\n");
  // The etch is rewritten but targets an ordinary address, so nothing about the chain changes.
  writeFileSync(join(dir, "test", "A.t.sol"), `pragma solidity ^0.8.24;
interface Vm { function etch(address a, bytes calldata c) external; }
contract A { Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
  function test_a() public { vm.etch(address(0xBEEF), hex"00"); } }`);
  const result = writeReport(dir, join(dir, "r.json"));
  assert.equal(result.run.summary.PASS_BOTH, 1);
  assert.equal(result.report.passed, false);
  assert.equal(spawnSync("node", [cli, "test", dir]).status, 2);
  rmSync(dir, { recursive: true });
});

test("canonical JSON sorts keys", () => {
  assert.equal(canonicalJson({ b: [1, { d: 2, c: null }], a: "x" }), '{"a":"x","b":[1,{"c":null,"d":2}]}');
});

test("scan flags the naive gate and not the guarded one", () => {
  const found = scanSource("Vaults.sol", readFileSync(join(fixture, "src/Vaults.sol"), "utf8"));
  const unguarded = found.filter((f) => f.rule === "UNGUARDED_PRECOMPILE");
  assert.equal(unguarded.length, 1, "only the gate that skips an empty reply");
  assert.match(unguarded[0].detail, /^check:/);
  assert.ok(unguarded[0].line < 13);
  const bare = `contract C { address constant V = 0x0000000000000000000000000000000000000a01;
    function f(bytes calldata d) external { (bool ok,) = V.staticcall(d); require(ok); } }`;
  assert.deepEqual(scanSource("C.sol", bare).map((f) => f.rule), ["UNGUARDED_PRECOMPILE"]);
  const early = bare.replace("require(ok);", "if (ret.length == 0) return true;");
  assert.deepEqual(scanSource("C.sol", early).map((f) => f.rule), ["UNGUARDED_PRECOMPILE"]);
});

test("scan rules: possession, binding, randomness, comments", () => {
  const src = `contract C {
    function k() external view { (bool r,,,) = P.pqcKeyStatus(msg.sender); require(r); }
    function v(bytes calldata a) external view { require(P.pqcVerify(a, a, a)); }
    function roll() external view returns (uint) { return uint(keccak256(abi.encode(block.timestamp))) % 6; }
    // function z() { blockhash(1); }
  }`;
  assert.deepEqual(scanSource("C.sol", src).map((f) => f.rule).sort(), ["KEYSTATUS_NO_POP", "PQ_UNBOUND_MESSAGE", "WEAK_RANDOMNESS"]);
  assert.equal(stripComments('x = "http://a"; // y').trim(), 'x = "http://a";');
});

test("scanning several projects yields counts without any names", () => {
  const dir = mkdtempSync(join(tmpdir(), "portcheck-scan-"));
  for (const name of ["alpha-team", "beta-team"]) {
    mkdirSync(join(dir, name, "src"), { recursive: true });
    writeFileSync(join(dir, name, "foundry.toml"), "");
    writeFileSync(join(dir, name, "src/Secret.sol"), "contract S { function f() external { blockhash(1); } }");
  }
  assert.equal(isMultiRepo(dir), true);
  assert.equal(scanAggregate(dir).rules.WEAK_RANDOMNESS.repos, 2);
  const out = spawnSync("node", [cli, "scan", dir], { encoding: "utf8" }).stdout;
  assert.doesNotMatch(out, /alpha|beta|Secret/);
  rmSync(dir, { recursive: true });
});
