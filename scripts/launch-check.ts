// Prints what still blocks production launch (REQ-027, SC-015) and exits 1 while anything does.
//   node scripts/launch-check.ts            run before launch: fails while blocked
//   node scripts/launch-check.ts --report   CI job summary: always exits 0, never hides the list
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { evaluateLaunchGate, renderLaunchGate } from "../tests/verification/launch-gate.ts";

const report = evaluateLaunchGate(readFileSync(join("_docs", "SECURITY.md"), "utf8"));
process.stdout.write(renderLaunchGate(report));
if (!report.ready && !process.argv.includes("--report")) process.exitCode = 1;
