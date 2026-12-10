// Command-line replay, using exactly the same engine as the website's upload page.
//   npx tsx scripts/replay.ts day-1.json > results-day-1.json
// Prints a summary to stderr; the report (JSON array) goes to stdout.
import { readFileSync } from "node:fs";
import { runReplay } from "../src/lib/replay";
import { validateReport } from "../src/lib/reportSchema";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npx tsx scripts/replay.ts <day-file.json>");
  process.exit(1);
}
async function main() {
  const started = Date.now();
  const { report, summary } = await runReplay(JSON.parse(readFileSync(file, "utf8")));
  const problems = validateReport(report);
  console.error(JSON.stringify({ ...summary, seconds: (Date.now() - started) / 1000, schemaProblems: problems.slice(0, 10) }, null, 2));
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  if (problems.length) process.exit(2);
}
main();
