import { readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { keccak256, toBytes } from "viem";
import { solidityFiles } from "./files.js";
import { runProfiles, type TestRun } from "./runner.js";

export const REPORT_SCHEMA = "portcheck.report/v1";

/** JSON with recursively sorted keys and no insignificant whitespace. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function sourceHash(root: string): `0x${string}` {
  const dir = resolve(root);
  const files = solidityFiles(dir, new Set(["lib", "node_modules", "out", "cache", "broadcast", ".git"]));
  const manifest = files.map((f) => [relative(dir, f).replaceAll("\\", "/"), keccak256(readFileSync(f))]);
  return keccak256(toBytes(canonicalJson(manifest)));
}

export function buildReport(run: TestRun, hash: string, matchContract?: string) {
  return {
    schema: REPORT_SCHEMA,
    sourceHash: hash,
    matchContract: matchContract ?? null,
    mockSitesRewired: run.rewrites,
    passed: run.summary.SILENT_BYPASS === 0 && run.summary.DIVERGED === 0 && run.summary.TESTNET_FAIL === 0,
    summary: run.summary,
    tests: run.tests,
    warnings: run.warnings,
  };
}

/** Runs both profiles and writes the report. The hash covers the exact bytes written. */
export function writeReport(foundryDir: string, out: string, opts: { matchContract?: string } = {}) {
  const run = runProfiles(foundryDir, opts);
  const report = buildReport(run, sourceHash(foundryDir), opts.matchContract);
  const bytes = toBytes(canonicalJson(report));
  writeFileSync(out, bytes);
  return { report, reportHash: keccak256(bytes), path: resolve(out), run };
}
