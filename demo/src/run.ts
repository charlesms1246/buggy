const STEPS = ["setup", "deploy", "exploit-portcheck", "qguard", "portcullis", "live", "attest"];

const wanted = process.argv[2];
if (wanted !== "all" && !STEPS.includes(wanted)) {
  console.error(`usage: run.ts <all|${STEPS.join("|")}>`);
  process.exit(2);
}
for (const step of wanted === "all" ? STEPS : [wanted]) {
  console.log(`\n== ${step}`);
  await (await import(`./${step}.ts`)).default();
}
