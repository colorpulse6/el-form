#!/usr/bin/env node

/**
 * Verifies the public packed hooks package against real Standard Schema
 * providers. This must stay a clean consumer: no workspace aliases or local
 * source imports are available after the package has been packed.
 *
 * Usage: node scripts/test-standard-schema-consumer.mjs --offline --skip-build
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const scratch = mkdtempSync(join(tmpdir(), "el-form-standard-schema-consumer-"));
const tarballs = join(scratch, "tarballs");
const consumer = join(scratch, "consumer");
const packages = ["el-form-core", "el-form-react-hooks"];
const offline = process.argv.includes("--offline");
const skipBuild = process.argv.includes("--skip-build");

function run(command, args, cwd = root) {
  process.stdout.write(`\n$ ${command} ${args.join(" ")}\n`);
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function packPackages() {
  mkdirSync(tarballs, { recursive: true });
  for (const name of packages) {
    if (!skipBuild) run("pnpm", ["--filter", `${name}...`, "run", "build"]);
    const packageDir = join(root, "packages", name);
    run("pnpm", ["pack", "--pack-destination", tarballs], packageDir);
  }
}

function localTarballs() {
  return Object.fromEntries(packages.map((name) => {
    const { version } = JSON.parse(readFileSync(join(root, "packages", name, "package.json"), "utf8"));
    const tarball = join(tarballs, `${name}-${version}.tgz`);
    if (!existsSync(tarball)) throw new Error(`Missing packed ${name} tarball: ${tarball}`);
    return [name, `file:${tarball}`];
  }));
}

try {
  packPackages();
  mkdirSync(consumer, { recursive: true });
  cpSync(join(root, "scripts/fixtures/standard-schema-consumer"), consumer, { recursive: true });
  const local = localTarballs();
  writeJson(join(consumer, "package.json"), {
    name: "isolated-el-form-standard-schema-consumer",
    private: true,
    type: "module",
    packageManager: "pnpm@8.15.0",
    dependencies: {
      ...local,
      react: "18.3.1",
      "react-dom": "18.3.1",
      valibot: "1.5.0",
      yup: "1.7.1",
    },
    devDependencies: {
      "@types/react": "18.3.23",
      "@types/react-dom": "18.3.7",
      "@testing-library/react": "14.3.1",
      jsdom: "24.1.3",
      typescript: "5.2.2",
      vitest: "2.1.9",
    },
    pnpm: { overrides: local },
  });
  writeFileSync(join(consumer, ".npmrc"), "auto-install-peers=false\n");
  const installArgs = ["install", "--ignore-scripts", "--no-lockfile"];
  if (offline) installArgs.push("--offline");
  run("pnpm", installArgs, consumer);
  run("pnpm", ["exec", "tsc", "--noEmit", "--project", "tsconfig.json"], consumer);
  run("pnpm", ["exec", "vitest", "run", "--maxWorkers=1", "--minWorkers=1"], consumer);
  process.stdout.write("\nInstalled Standard Schema consumer passed.\n");
} finally {
  rmSync(scratch, { recursive: true, force: true });
  process.stdout.write(`Removed disposable consumer: ${scratch}\n`);
}
