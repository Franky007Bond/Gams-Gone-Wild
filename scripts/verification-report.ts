// Prints the REQ-028 verification matrix as Markdown. CI appends it to the job summary:
// `node scripts/verification-report.ts >> "$GITHUB_STEP_SUMMARY"`.
import { renderReport } from "../tests/verification/matrix.ts";

process.stdout.write(renderReport());
