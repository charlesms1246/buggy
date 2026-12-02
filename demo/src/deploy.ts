import { toHex } from "viem";
import { actors, address, deploy, INACTIVE_PRECOMPILE, read, withWindow } from "./lib.ts";

export default async function deployKit() {
  const { main } = await actors();
  const pubkey = toHex(main.pqc.publicKey);
  // Contract creation is only admitted by an unscoped window.
  await withWindow(main, {}, async () => {
    const probe = await deploy(main, "CapabilityProbe");
    await deploy(main, "Attestations");
    await deploy(main, "QGuard", [address(main)]);
    await deploy(main, "Portcullis");
    await deploy(main, "NaiveVault", [INACTIVE_PRECOMPILE, pubkey]);
    await deploy(main, "GuardedVault", [INACTIVE_PRECOMPILE, pubkey]);
    await deploy(main, "DemoToken");
    const [verify, keyStatus, prism, aiRisk, aiAnomaly] = await read<boolean[]>("CapabilityProbe", probe, "probe");
    console.log("  probe:", { verify, keyStatus, prism, aiRisk, aiAnomaly });
  });
}
