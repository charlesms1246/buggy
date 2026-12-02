import { maxUint256, parseEther } from "viem";
import { actors, address, deployed, evm, read, send, sendExpectingRevert, sleep, windowState, withWindow } from "./lib.ts";

const STEP = "portcullis";
const TTL = 180;

export default async function portcullis() {
  const { main: owner, spender } = await actors();
  const token = deployed("DemoToken");
  const manager = deployed("Portcullis");
  const onToken = (fn: string, args: unknown[]) => ({ contract: "DemoToken", to: token, fn, args });
  const pull = (amount: string) => ({
    contract: "Portcullis",
    to: manager,
    fn: "transferFrom",
    args: [address(owner), address(spender), parseEther(amount), token],
  });
  const balance = () => read<bigint>("DemoToken", token, "balanceOf", [address(owner)]);

  console.log("Problem: a plain ERC-20 approval outlives the window it was made in");
  await withWindow(owner, { allowedTargets: [token] }, async () => {
    await send(owner, STEP, "Mint demo tokens to the owner", onToken("mint", [address(owner), parseEther("1000")]));
    await send(owner, STEP, "Owner makes a plain unlimited approval", onToken("approve", [address(spender), maxUint256]));
  });
  if ((await windowState(owner)).live) throw new Error("owner window still live");
  await withWindow(spender, { allowedTargets: [token] }, async () => {
    await send(
      spender,
      STEP,
      "Spender pulls tokens after the owner's window closed",
      onToken("transferFrom", [address(owner), address(spender), parseEther("400")]),
    );
  });

  console.log("Fix: a Portcullis grant has a cap and an expiry");
  await withWindow(owner, { allowedTargets: [token, manager] }, async () => {
    await send(owner, STEP, "Owner revokes the plain approval", onToken("approve", [address(spender), 0n]));
    await send(owner, STEP, "Owner approves Portcullis on the token", onToken("approve", [manager, maxUint256]));
    await send(owner, STEP, `Owner grants 100 tokens for ${TTL} seconds`, {
      contract: "Portcullis",
      to: manager,
      fn: "approveForWindow",
      args: [token, address(spender), parseEther("100"), TTL],
    });
  });
  const [, expiration] = await read<[bigint, number, number]>("Portcullis", manager, "allowance", [
    address(owner),
    token,
    address(spender),
  ]);
  await withWindow(spender, { allowedTargets: [manager] }, async () => {
    await sendExpectingRevert(spender, STEP, "Portcullis refuses a pull above the cap", pull("150"), "InsufficientAllowance");
    await send(spender, STEP, "Spender pulls within cap and time", pull("40"));
    while ((await evm.getBlock()).timestamp <= BigInt(expiration)) await sleep(5000);
    await sendExpectingRevert(spender, STEP, "Portcullis refuses a pull after expiry", pull("10"), "AllowanceExpired");
  });
  console.log(`  owner token balance: ${(await balance()) / 10n ** 18n}`);
}
