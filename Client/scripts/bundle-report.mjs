// Prints first-load JS for / and /share from Next's build stats and fails if /share grew >10% over the committed budget.
import { appendFileSync, readFileSync } from "node:fs";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const stats = read("../.next/diagnostics/route-bundle-stats.json");
const budget = read("../bundle-budget.json");
const kb = (b) => `${(b / 1000).toFixed(1)} KB`;

const rows = ["/", "/share"].map((route) => {
  const bytes = stats.find((r) => r.route === route)?.firstLoadUncompressedJsBytes;
  if (bytes === undefined) throw new Error(`No stats for ${route}`);
  if (route === "/share" && budget[route] === undefined) {
    console.error("bundle-budget.json has no /share entry. Add one.");
    process.exit(1);
  }
  return { route, bytes, budget: budget[route] };
});

const table = [
  "| Route | First-load JS (uncompressed) | Budget |",
  "|---|---|---|",
  ...rows.map((r) => `| ${r.route} | ${kb(r.bytes)} | ${kb(r.budget)} |`),
].join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Client bundle\n\n${table}\n`);
}

const share = rows.find((r) => r.route === "/share");
if (share.bytes > share.budget * 1.1) {
  console.error(`/share is ${kb(share.bytes)}, over budget ${kb(share.budget)} +10%. Raise bundle-budget.json in this PR if intended.`);
  process.exit(1);
}
