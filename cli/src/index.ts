#!/usr/bin/env node
import { parseArgs } from "node:util";
import { NETWORKS, type NetworkName } from "./precompiles.js";
import { formatProbe, probeNetwork } from "./probe.js";
import { writeReport } from "./report.js";
import { exitCode, formatRun, runProfiles } from "./runner.js";
import { formatAggregate, formatScan, isMultiRepo, scanAggregate, scanDir } from "./scan.js";

const USAGE = `portcheck: find PQ security gates that silently pass on a chain without the precompile

  portcheck probe [--network testnet|mainnet|both] [--json]
  portcheck test <foundryDir> [--match-contract X] [--json]
  portcheck scan <dir> [--aggregate] [--json]
  portcheck report <foundryDir> [--match-contract X] [--out FILE] [--json]

Exit codes for test and report: 0 clean, 1 silent bypass, 2 needs review or could not run.`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      network: { type: "string", default: "both" },
      "match-contract": { type: "string" },
      out: { type: "string", default: "portcheck-report.json" },
      aggregate: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, dir] = positionals;
  const print = (data: unknown, text: () => string) => console.log(values.json ? JSON.stringify(data, null, 2) : text());
  const matchContract = values["match-contract"];

  if (values.help || !command) {
    console.log(USAGE);
    return values.help ? 0 : 2;
  }
  if (command === "probe") {
    const names = (values.network === "both" ? Object.keys(NETWORKS) : [values.network]) as NetworkName[];
    if (names.some((n) => !(n in NETWORKS))) throw new Error(`unknown network ${values.network}`);
    const results: Awaited<ReturnType<typeof probeNetwork>>[] = [];
    for (const n of names) results.push(await probeNetwork(n));
    print(results, () => formatProbe(results));
    return results.some((r) => r.qorNamespace === "unknown" || r.precompiles.some((p) => p.status === "unknown")) ? 2 : 0;
  }
  if (!dir) throw new Error(`${command} needs a directory`);
  if (command === "test") {
    const run = runProfiles(dir, { matchContract });
    print(run, () => formatRun(run));
    return exitCode(run.summary);
  }
  if (command === "scan") {
    // Several projects in one directory are only ever reported as counts.
    if (values.aggregate || isMultiRepo(dir)) {
      const result = scanAggregate(dir);
      print(result, () => formatAggregate(result));
    } else {
      const result = scanDir(dir);
      print(result, () => formatScan(result));
    }
    return 0;
  }
  if (command === "report") {
    const { reportHash, path, report, run } = writeReport(dir, values.out, { matchContract });
    print({ reportHash, path, passed: report.passed, summary: report.summary },
      () => `${formatRun(run)}\n\nreport:     ${path}\npassed:     ${report.passed}\nreportHash: ${reportHash}`);
    return exitCode(run.summary);
  }
  throw new Error(`unknown command ${command}\n\n${USAGE}`);
}

main(process.argv.slice(2)).then(
  (code) => { process.exitCode = code; },
  (e: Error) => {
    console.error(`portcheck: ${e.message}`);
    process.exitCode = 2;
  },
);
