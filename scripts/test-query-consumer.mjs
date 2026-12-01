import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), "el-form-query-consumer-"));
const packages = ["el-form-core", "el-form-react-hooks", "el-form-react-query"];
const matrix = [
  { react: "18.3.1", types: "18.3.23", typesDom: "18.3.7", query: "5.0.0", ts: "5.2.2", zod: "3.22.0" },
  { react: "19.2.3", types: "19.2.1", typesDom: "19.2.1", query: "5.108.4", ts: "5.9.3", zod: "4.0.17" },
];
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit" });
const json = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n");

try {
  if (!process.argv.includes("--skip-build")) {
    run("pnpm", ["--filter", "el-form-react-query...", "build"], root);
  }
  const local = {};
  for (const name of packages) {
    const dir = join(root, "packages", name);
    const { version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    run("pnpm", ["pack", "--pack-destination", scratch], dir);
    local[name] = "file:" + join(scratch, name + "-" + version + ".tgz");
  }
  for (const { react, types, typesDom, query, ts, zod } of matrix) {
    const dir = join(scratch, "react-" + react);
    mkdirSync(dir);
    cpSync(join(root, "scripts/fixtures/query-consumer"), dir, { recursive: true });
    json(join(dir, "package.json"), {
      name: "isolated-el-form-query-consumer", private: true, type: "module", packageManager: "pnpm@8.15.0",
      dependencies: { ...local, react, "react-dom": react, "@tanstack/react-query": query, zod },
      devDependencies: { typescript: ts, "@types/react": types, "@types/react-dom": typesDom, jsdom: "24.1.3" },
      pnpm: { overrides: local },
    });
    json(join(dir, "tsconfig.json"), {
      compilerOptions: {
        strict: true, skipLibCheck: true, noEmit: true, jsx: "react-jsx",
        module: "NodeNext", moduleResolution: "NodeNext", target: "ES2020",
      }, include: ["editor.tsx"],
    });
    writeFileSync(join(dir, ".npmrc"), "auto-install-peers=false\n");
    const args = ["install", "--no-lockfile", "--ignore-scripts"];
    if (process.argv.includes("--offline")) args.push("--offline");
    run("pnpm", args, dir);
    run("pnpm", ["exec", "tsc"], dir);
    run(process.execPath, ["runtime.mjs"], dir);
    console.log("PASS installed React " + react + ", Query " + query + ", TypeScript " + ts + ", Zod " + zod);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
