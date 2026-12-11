import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { publicSummary } from "./public-summary.mjs";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error("Usage: node bench/report.mjs run.json summary.json");
const summary = publicSummary(JSON.parse(readFileSync(input, "utf8")));
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify(summary, null, 2) + "\n");
