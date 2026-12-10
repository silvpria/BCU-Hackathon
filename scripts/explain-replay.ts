// Prints every non-green record a replay produces, with the reason, so a report can be checked by eye.
//   npx tsx scripts/explain-replay.ts stage2-day-1.json
import { readFileSync } from "node:fs";
import { runReplay } from "../src/lib/replay";

async function main() {
  const r = await runReplay(JSON.parse(readFileSync(process.argv[2], "utf8")));
  for (const m of r.messages) if (m.record.color !== "green") console.log(m.record.time.slice(11, 19), m.record.type, "|", m.text);
}
main();
