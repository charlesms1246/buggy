import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { applyMainnetProfile } from "./profile.js";

export type Classification = "PASS_BOTH" | "FAIL_CLOSED" | "SILENT_BYPASS" | "DIVERGED" | "TESTNET_FAIL" | "SKIPPED";

export interface Outcome {
  status: "Success" | "Failure" | "Skipped" | "Missing";
  reason: string | null;
}

export interface TestRow {
  suite: string;
  name: string;
  testnet: Outcome["status"];
  mainnet: Outcome["status"];
  classification: Classification;
  reason: string | null;
}

// Reasons that can only come from a revert in the code under test. Anything else may be a test's own
// complaint that a forgery was accepted, which is indistinguishable from a revert string.
const PROVEN_REVERT = /^(?:setUp: )?EvmError:|precompile[ _]?inactive|MalformedReturn\(/i;

const INACTIVE = /precompile[ _]?inactive|MalformedReturn\(/i;

export const NEUTRALISED_LABEL = "portcheck:neutralised";

export interface TestRun {
  tests: TestRow[];
  summary: Record<Classification, number>;
  rewrites: number;
  /** Whether the mainnet profile really switched off a precompile mock. Without that, a pass proves nothing. */
  profiled: boolean;
  warnings: string[];
}

export function classify(testnet: Outcome, mainnet: Outcome): Classification {
  if (testnet.status === "Skipped") return "SKIPPED";
  if (testnet.status !== "Success") return "TESTNET_FAIL";
  if (mainnet.status === "Success") return "PASS_BOTH";
  if (mainnet.status !== "Failure") return "DIVERGED";
  const reason = mainnet.reason ?? "";
  if (/did not revert/i.test(reason)) return "SILENT_BYPASS";
  // A mismatched vm.expectRevert proves a revert, but not where it came from: a gate that let the call through can
  // still revert later (an empty vault's "send failed"). Only count it when the actual error is the missing precompile.
  const mismatch = /^(?:setUp: )?Error != expected error: ([\s\S]*?) != /.exec(reason);
  if (mismatch) return INACTIVE.test(mismatch[1]) ? "FAIL_CLOSED" : "DIVERGED";
  return PROVEN_REVERT.test(reason) ? "FAIL_CLOSED" : "DIVERGED";
}

type ForgeJson = Record<string, { test_results: Record<string, { status: Outcome["status"]; reason: string | null }> }>;

export function parseForge(stdout: string): Map<string, Map<string, Outcome>> {
  const start = stdout.indexOf("{");
  const json = JSON.parse(stdout.slice(start)) as ForgeJson;
  return new Map(
    Object.entries(json).map(([suite, v]) => [
      suite,
      new Map(Object.entries(v.test_results).map(([name, r]) => [name, { status: r.status, reason: r.reason }])),
    ]),
  );
}

export function compare(testnet: Map<string, Map<string, Outcome>>, mainnet: Map<string, Map<string, Outcome>>): TestRow[] {
  const rows: TestRow[] = [];
  for (const [suite, tests] of testnet) {
    const other = mainnet.get(suite);
    // When setUp fails, forge reports only setUp for the whole suite.
    const setUp = other?.get("setUp()");
    for (const [name, a] of tests) {
      const b: Outcome = other?.get(name) ??
        (setUp ? { status: "Failure", reason: `setUp: ${setUp.reason ?? "reverted"}` } : { status: "Missing", reason: null });
      rows.push({
        suite,
        name,
        testnet: a.status,
        mainnet: b.status,
        classification: classify(a, b),
        reason: a.status === "Failure" ? a.reason : b.reason,
      });
    }
  }
  const key = (r: TestRow) => `${r.suite}:${r.name}`;
  return rows.sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
}

export function summarize(rows: TestRow[]): Record<Classification, number> {
  const summary: Record<Classification, number> = {
    PASS_BOTH: 0, FAIL_CLOSED: 0, SILENT_BYPASS: 0, DIVERGED: 0, TESTNET_FAIL: 0, SKIPPED: 0,
  };
  for (const row of rows) summary[row.classification]++;
  return summary;
}

export function exitCode(run: Pick<TestRun, "summary" | "profiled">): number {
  if (run.summary.SILENT_BYPASS > 0) return 1;
  return run.summary.DIVERGED > 0 || run.summary.TESTNET_FAIL > 0 || !run.profiled ? 2 : 0;
}

function forgeTest(root: string, matchContract?: string): { results: Map<string, Map<string, Outcome>>; stdout: string } {
  const args = ["test", "--json", "--fuzz-seed", "0x1"];
  if (matchContract) args.push("--match-contract", matchContract);
  // The project's tests still run as code on this machine: switch off ffi and file access so a test cannot run commands.
  const env = { ...process.env, FOUNDRY_FFI: "false", FOUNDRY_FS_PERMISSIONS: "[]" };
  const run = spawnSync("forge", args, { cwd: root, encoding: "utf8", maxBuffer: 512 * 1024 * 1024, env });
  if (run.error) throw new Error(`could not run forge: ${run.error.message}`);
  try {
    return { results: parseForge(run.stdout), stdout: run.stdout };
  } catch {
    throw new Error(`forge test produced no results:\n${(run.stderr || run.stdout).slice(-4000)}`);
  }
}

export function runProfiles(foundryDir: string, opts: { matchContract?: string } = {}): TestRun {
  const source = resolve(foundryDir);
  if (!existsSync(join(source, "foundry.toml"))) throw new Error(`${source} has no foundry.toml`);
  const temp = mkdtempSync(join(tmpdir(), "portcheck-"));
  const root = join(temp, basename(source));
  try {
    const skip = new Set(["out", "cache", "broadcast", ".git", "node_modules"].map((d) => join(source, d)));
    cpSync(source, root, { recursive: true, filter: (path) => !skip.has(path) });
    if (existsSync(join(source, "node_modules"))) symlinkSync(join(source, "node_modules"), join(root, "node_modules"));
    const testnet = forgeTest(root, opts.matchContract).results;
    const { rewrites, warnings } = applyMainnetProfile(root);
    const mainnet = forgeTest(root, opts.matchContract);
    const tests = compare(testnet, mainnet.results);
    const profiled = mainnet.stdout.includes(NEUTRALISED_LABEL);
    if (!profiled) warnings.push("no precompile mock was disabled in the mainnet profile: needs review, not a pass");
    if (tests.length === 0) throw new Error("no tests matched");
    return { tests, summary: summarize(tests), rewrites, profiled, warnings };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export function formatRun(run: TestRun): string {
  const width = Math.min(70, Math.max(...run.tests.map((t) => t.name.length), 4));
  const lines: string[] = [];
  let suite = "";
  for (const t of run.tests) {
    if (t.suite !== suite) {
      suite = t.suite;
      lines.push("", suite, `  ${"TEST".padEnd(width)}  TESTNET  MAINNET  VERDICT`);
    }
    const short = (s: Outcome["status"]) => ({ Success: "pass", Failure: "FAIL", Skipped: "skip", Missing: "-" })[s];
    lines.push(`  ${t.name.padEnd(width)}  ${short(t.testnet).padEnd(7)}  ${short(t.mainnet).padEnd(7)}  ${t.classification}`);
    if (t.classification !== "PASS_BOTH" && t.reason) lines.push(`      ${t.reason.slice(0, 200)}`);
  }
  lines.push("", Object.entries(run.summary).filter(([, n]) => n > 0).map(([k, n]) => `${k}: ${n}`).join("  "));
  lines.push(`mock cheatcode sites rewired for the mainnet profile: ${run.rewrites}`);
  for (const w of run.warnings) lines.push(`warning: ${w}`);
  if (run.summary.SILENT_BYPASS > 0) {
    lines.push("CRITICAL: a call that must revert goes through when the precompile is inactive.");
  }
  return lines.join("\n");
}
