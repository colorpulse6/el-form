import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const packages = [
  ["el-form-core", "node"],
  ["el-form-react-hooks", "jsdom"],
  ["el-form-react-components", "jsdom"],
  ["el-form-react", "node"],
  ["el-form-mcp", "node"],
  ["el-form-react-query", "jsdom"],
];
const reportPath = process.argv.indexOf("--output");
if (reportPath !== -1 && !process.argv[reportPath + 1]) throw new Error("--output requires a JSON filename.");
const metrics = ["lines", "branches", "functions", "statements"];
const scratch = mkdtempSync(join(tmpdir(), "el-form-unit-coverage-"));
const results = {};
const totals = Object.fromEntries(metrics.map(name => [name, { covered: 0, total: 0 }]));
const run = (args, cwd) => execFileSync("pnpm", args, { cwd, stdio: "inherit" });

try {
  if (!process.argv.includes("--skip-build")) {
    run(["build:packages"], root);
    run(["--filter", "el-form-mcp", "build"], root);
  }
  for (const [name, environment] of packages) {
    const reports = join(scratch, name);
    run([
      "exec", "vitest", "run", "--environment", environment, "--maxWorkers=1", "--minWorkers=1",
      "--coverage.enabled", "--coverage.provider=v8", "--coverage.all=true",
      "--coverage.include=src/**/*.{ts,tsx}", "--coverage.exclude=**/__tests__/**",
      "--coverage.exclude=**/*.test.{ts,tsx}", "--coverage.exclude=**/*.d.ts",
      "--coverage.reporter=json-summary", "--coverage.reportsDirectory=" + reports,
    ], join(root, "packages", name));
    const files = JSON.parse(readFileSync(join(reports, "coverage-summary.json"), "utf8"));
    results[name] = { total: files.total, files: {} };
    for (const [path, stats] of Object.entries(files)) {
      if (path === "total") continue;
      results[name].files[path.replace(root, "")] = stats;
    }
    for (const metric of metrics) {
      totals[metric].covered += files.total[metric].covered;
      totals[metric].total += files.total[metric].total;
    }
  }
  const score = ({ covered, total }) => total ? (100 * covered / total).toFixed(1) + "%" : "n/a";
  const rows = Object.entries(results).map(([name, { total }]) => [
    name, ...metrics.map(metric => score(total[metric])),
  ]);
  rows.push(["Combined", ...metrics.map(metric => score(totals[metric]))]);
  console.log(["Package", ...metrics].join("\t"));
  rows.forEach(row => console.log(row.join("\t")));
  if (reportPath !== -1) {
    writeFileSync(resolve(process.argv[reportPath + 1]), JSON.stringify({ totals, packages: results }, null, 2) + "\n");
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
