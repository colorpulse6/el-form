#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const versions = ["16.8.0", "16.14.0", "17.0.2", "18.0.0", "19.3.1"];
const packages = ["el-form-core", "el-form-react-hooks", "el-form-react-components", "el-form-react"];
const flags = new Set(process.argv.slice(2));
if ([...flags].some(flag => !["--skip-build", "--offline"].includes(flag))) {
  throw new Error("Supported options are --skip-build and --offline.");
}
const scratch = mkdtempSync(join(tmpdir(), "el-form-react-compat-"));
const packed = join(scratch, "packed");
const pnpm = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

try {
  mkdirSync(packed);
  const tarballs = {};
  for (const name of packages) {
    const cwd = join(root, "packages", name);
    const { version } = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
    if (!flags.has("--skip-build")) execFileSync(pnpm, ["run", "build"], { cwd, stdio: "inherit" });
    execFileSync(pnpm, ["pack", "--pack-destination", packed], { cwd, stdio: "inherit" });
    tarballs[name] = "file:" + join(packed, name + "-" + version + ".tgz");
  }

  for (const version of versions) {
    const cwd = join(scratch, "react-" + version);
    cpSync(join(root, "scripts/fixtures/react-compatibility"), cwd, { recursive: true });
    writeFileSync(join(cwd, "package.json"), JSON.stringify({
      name: "isolated-react-compatibility-consumer", private: true, type: "module", packageManager: "pnpm@8.15.0",
      dependencies: { ...tarballs, react: version, "react-dom": version, zod: "3.22.0", jsdom: "24.1.3" },
      pnpm: { overrides: tarballs },
    }));
    writeFileSync(join(cwd, ".npmrc"), "auto-install-peers=false\n");
    const installArgs = ["install", "--ignore-scripts", "--no-lockfile"];
    if (flags.has("--offline")) installArgs.push("--offline");
    execFileSync(pnpm, installArgs, { cwd, stdio: "inherit" });
    for (const format of ["cjs", "esm"]) {
      for (const environment of ["ssr", "dom"]) {
        execFileSync(process.execPath, ["consumer.mjs", format, environment, version], {
          cwd, stdio: "inherit", timeout: 30_000,
        });
      }
    }
    rmSync(cwd, { recursive: true, force: true });
  }
  console.log("React compatibility matrix passed: " + versions.join(", "));
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
