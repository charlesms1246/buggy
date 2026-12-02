import { actors, address, ensureKey, evm, mldsaSign, PQC_VERIFY, qor, save, state } from "./lib.ts";
import { encodeFunctionData, parseAbi, toHex } from "viem";

const verifyAbi = parseAbi(["function pqcVerify(bytes pubkey, bytes signature, bytes message) view returns (bool)"]);

export default async function setup() {
  const { main, spender } = await actors();
  for (const a of [main, spender]) {
    console.log(`${a.cosmos} / ${a.evm}: ${qor(await evm.getBalance({ address: address(a) }))}`);
    await ensureKey(a);
  }
  // Sanity check that local ML-DSA-87 signatures verify on chain before anything depends on them.
  const message = toHex("buggy demo setup");
  const data = encodeFunctionData({
    abi: verifyAbi,
    functionName: "pqcVerify",
    args: [toHex(main.pqc.publicKey), mldsaSign(main, message), message],
  });
  const reply = await evm.call({ to: PQC_VERIFY, data });
  if (!reply.data || BigInt(reply.data) !== 1n) throw new Error(`pqcVerify rejected a local signature: ${reply.data}`);
  console.log("  pqcVerify accepts a locally produced signature");
  state.deployer = main.evm;
  save();
}
