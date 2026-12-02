import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { keccak256, type Hex } from "viem";
import { actors, address, deployed, mldsaSign, read, send, withWindow } from "./lib.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const REPORT = "demo/report.guarded.json";

/** Runs the checker over the guarded vault's tests and anchors the report hash on chain. */
export default async function attest() {
  const { main } = await actors();
  const registry = deployed("Attestations");
  const target = deployed("GuardedVault");
  const out = execFileSync(
    "node",
    ["cli/dist/index.js", "report", "contracts", "--match-contract", "GuardedVaultPortcheckTest", "--out", REPORT, "--json"],
    { cwd: ROOT, encoding: "utf8" },
  );
  const { reportHash, passed } = JSON.parse(out);
  if (keccak256(readFileSync(ROOT + REPORT)) !== reportHash) throw new Error("report hash mismatch");
  console.log(`  report ${reportHash} passed=${passed}`);
  if (!passed) throw new Error("report did not pass; not anchoring it");

  const nonce = await read<bigint>("Attestations", registry, "nonces", [address(main)]);
  const message = await read<Hex>("Attestations", registry, "attestMessage", [target, reportHash, passed, nonce]);
  await withWindow(main, { allowedTargets: [registry], validators: [registry] }, async () => {
    await send(main, "attest", "ML-DSA signed attestation for GuardedVault", {
      contract: "Attestations",
      to: registry,
      fn: "attest",
      args: [target, reportHash, passed, mldsaSign(main, message)],
    });
  });
  console.log("  latest:", await read("Attestations", registry, "latest", [target, address(main)]));
}
