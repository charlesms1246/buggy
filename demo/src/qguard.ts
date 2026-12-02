import { parseEther, type Hex } from "viem";
import {
  actors,
  address,
  deployed,
  evm,
  expectRevert,
  mldsaSign,
  qor,
  read,
  send,
  sendExpectingRevert,
  transfer,
  withWindow,
} from "./lib.ts";

const STEP = "qguard";

export default async function qguard() {
  const { main, spender } = await actors();
  const wallet = deployed("QGuard");
  const value = parseEther("0.1");
  const to = address(spender);

  await withWindow(main, { allowedTargets: [wallet], validators: [wallet] }, async () => {
    await transfer(main, STEP, "Fund QGuard", wallet, parseEther("0.3"));

    const nonce = await read<bigint>("QGuard", wallet, "nonce");
    const deadline = (await evm.getBlock()).timestamp + 600n;
    const message = await read<Hex>("QGuard", wallet, "executeMessage", [to, value, "0x", nonce, deadline]);
    const signature = mldsaSign(main, message);
    // Flip the last byte: right length, wrong signature.
    const forged = (signature.slice(0, -2) + (signature.endsWith("00") ? "01" : "00")) as Hex;
    const execute = (sig: Hex) => ({ contract: "QGuard", to: wallet, fn: "execute", args: [to, value, "0x", sig, deadline] });

    await expectRevert(main, execute("0x"), "PQSignatureInvalid");
    await sendExpectingRevert(
      main,
      STEP,
      "QGuard refuses a forged ML-DSA signature despite a valid classical sender",
      execute(forged),
      "PQSignatureInvalid",
    );
    await send(main, STEP, "QGuard executes an ML-DSA-87 signed transfer", execute(signature));
    await sendExpectingRevert(main, STEP, "QGuard refuses a replayed signature", execute(signature), "PQSignatureInvalid");
  });
  console.log(`  QGuard: ${qor(await evm.getBalance({ address: wallet }))}`);
}
