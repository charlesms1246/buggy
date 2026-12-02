import { keccak256, maxUint256, parseEther, toHex, type Address, type Hex } from "viem";
import {
  actors,
  address,
  deploy,
  deployed,
  evm,
  mldsaSign,
  PQC_VERIFY,
  qor,
  read,
  save,
  send,
  sendExpectingRevert,
  state,
  transfer,
  withWindow,
  type Call,
} from "./lib.ts";

const STEP = "live";
const FUND = parseEther("0.5");

/** Records what a transaction was meant to do next to what its receipt says. */
function annotate(label: string, expected: "success" | "reverted", reason?: string) {
  const tx = state.txs.find((t) => t.label === label)!;
  Object.assign(tx, { expected, ...(reason && { reason }) });
  save();
}

const flipLastByte = (sig: Hex) => (sig.slice(0, -2) + (sig.endsWith("00") ? "01" : "00")) as Hex;

/** The same gates against the precompile that really is active, plus grant revocation and ERC-1271. */
export default async function live() {
  const { main, spender } = await actors();
  const pubkey = toHex(main.pqc.publicKey);
  const to = address(spender);

  console.log("Vaults wired to the active pqcVerify precompile");
  let naive!: Address;
  let guarded!: Address;
  await withWindow(main, {}, async () => {
    for (const name of ["NaiveVault", "GuardedVault"]) {
      const key = `${name}Live`;
      const at = await deploy(main, name, [PQC_VERIFY, pubkey], { key, step: STEP });
      annotate(`Deploy ${key}`, "success");
      if (name === "NaiveVault") naive = at;
      else guarded = at;
    }
  });

  await withWindow(main, { allowedTargets: [naive, guarded], validators: [naive, guarded] }, async () => {
    for (const [key, at] of [["NaiveVaultLive", naive], ["GuardedVaultLive", guarded]] as const) {
      await transfer(main, STEP, `Fund ${key}`, at, FUND);
      annotate(`Fund ${key}`, "success");
    }
    const withdrawal = async (contract: string, at: Address) => {
      const nonce = await read<bigint>(contract, at, "nonce");
      const message = await read<Hex>(contract, at, "withdrawMessage", [to, FUND, nonce]);
      const signature = mldsaSign(main, message);
      const call = (sig: Hex): Call => ({ contract, to: at, fn: "withdraw", args: [to, FUND, sig] });
      return { signature, call };
    };
    for (const [contract, at, error] of [
      ["NaiveVault", naive, "BadSignature"],
      ["GuardedVault", guarded, "PQSignatureInvalid"],
    ] as const) {
      const { signature, call } = await withdrawal(contract, at);
      const label = `${contract}Live refuses a forged ML-DSA signature`;
      annotate(label, "reverted", await sendExpectingRevert(main, STEP, label, call(flipLastByte(signature)), error));
    }
    const { signature, call } = await withdrawal("GuardedVault", guarded);
    const paid = "GuardedVaultLive pays out on a valid ML-DSA-87 signature";
    await send(main, STEP, paid, call(signature));
    annotate(paid, "success");
    const replay = "GuardedVaultLive refuses the replayed signature";
    annotate(replay, "reverted", await sendExpectingRevert(main, STEP, replay, call(signature), "PQSignatureInvalid"));
  });
  console.log(`  NaiveVaultLive: ${qor(await evm.getBalance({ address: naive }))}`);
  console.log(`  GuardedVaultLive: ${qor(await evm.getBalance({ address: guarded }))}`);

  console.log("Portcullis grant revoked by lockdown");
  const token = deployed("DemoToken");
  const manager = deployed("Portcullis");
  const pull = (amount: string): Call => ({
    contract: "Portcullis",
    to: manager,
    fn: "transferFrom",
    args: [address(main), to, parseEther(amount), token],
  });
  const ownerSends = async (label: string, c: Call) => {
    await send(main, STEP, label, c);
    annotate(label, "success");
  };

  await withWindow(main, { allowedTargets: [token, manager] }, async () => {
    if ((await read<bigint>("DemoToken", token, "allowance", [address(main), manager])) < parseEther("100")) {
      await ownerSends("Owner approves Portcullis on the token (live run)", {
        contract: "DemoToken",
        to: token,
        fn: "approve",
        args: [manager, maxUint256],
      });
    }
    const expiration = (await evm.getBlock()).timestamp + 900n;
    await ownerSends("Owner grants 100 tokens with an explicit expiration", {
      contract: "Portcullis",
      to: manager,
      fn: "approve",
      args: [token, to, parseEther("100"), Number(expiration)],
    });
  });
  await withWindow(spender, { allowedTargets: [manager] }, async () => {
    const within = "Spender pulls 40 tokens within the explicit grant";
    await send(spender, STEP, within, pull("40"));
    annotate(within, "success");
    await withWindow(main, { allowedTargets: [manager] }, async () => {
      await ownerSends("Owner locks the grant down", {
        contract: "Portcullis",
        to: manager,
        fn: "lockdown",
        args: [[{ token, spender: to }]],
      });
    });
    // Lockdown clears the expiration as well as the amount, so the expiry check refuses first.
    const after = "Portcullis refuses a pull after lockdown";
    annotate(after, "reverted", await sendExpectingRevert(spender, STEP, after, pull("10"), "AllowanceExpired"));
  });

  console.log("QGuard ERC-1271, read-only");
  const wallet = deployed("QGuard");
  const hash = keccak256(toHex("buggy live ERC-1271 check"));
  const message = await read<Hex>("QGuard", wallet, "erc1271Message", [hash]);
  const signature = mldsaSign(main, message);
  const forgedSignature = flipLastByte(signature);
  const result = await read<Hex>("QGuard", wallet, "isValidSignature", [hash, signature]);
  const forgedResult = await read<Hex>("QGuard", wallet, "isValidSignature", [hash, forgedSignature]);
  console.log(`  valid signature -> ${result}, forged signature -> ${forgedResult}`);
  if (result !== "0x1626ba7e" || forgedResult !== "0xffffffff") throw new Error("unexpected ERC-1271 answer");
  state.erc1271 = { contract: wallet, hash, message, signature, result, forgedSignature, forgedResult };
  save();
}
