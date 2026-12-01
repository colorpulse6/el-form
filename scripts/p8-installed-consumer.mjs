#!/usr/bin/env node

/**
 * Compiles a clean consumer against packed public packages. This deliberately
 * avoids workspace path aliases so it catches published declaration failures.
 *
 * The pinned matrix spans the historic TypeScript floor and a React 19 / Zod 4
 * consumer. Pass `--offline` when a populated pnpm store is available.
 * The consumer itself never writes a lockfile.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const scratch = mkdtempSync(join(tmpdir(), "el-form-p8-consumer-"));
const tarballs = join(scratch, "tarballs");
const consumer = join(scratch, "consumer");
const packageNames = [
  "el-form-core",
  "el-form-react-hooks",
  "el-form-react-components",
  "el-form-react",
];
const react18 = {
  react: "18.3.1", reactTypes: "18.3.23", domTypes: "18.3.7", typescript: "5.2.2",
  testingLibrary: "14.3.1",
};
const consumers = [
  ...["3.22.0", "3.25.76", "4.0.17"].map(zod => ({ ...react18, zod })),
  {
    react: "19.3.1", reactTypes: "19.3.3", domTypes: "19.3.0", typescript: "5.9.3", zod: "4.6.7",
    // Testing Library 14 peers only React 18. Version 16 supports React 18 and 19.
    testingLibrary: "16.3.0",
  },
];
const verificationTestTools = { jsdom: "24.1.3", vitest: "2.1.9" };
const offline = process.argv.includes("--offline");
const skipBuild = process.argv.includes("--skip-build");
const browserFlag = process.argv.indexOf("--browser");
const browser = browserFlag === -1 ? undefined : process.argv[browserFlag + 1];
if (browserFlag !== -1 && !["chromium", "firefox", "webkit", "all"].includes(browser)) {
  throw new Error("--browser must be chromium, firefox, webkit, or all.");
}

function run(command, args, cwd = root) {
  process.stdout.write(`\n$ ${command} ${args.join(" ")}\n`);
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function packPackages() {
  mkdirSync(tarballs, { recursive: true });
  for (const packageName of packageNames) {
    if (!skipBuild) run("pnpm", ["--filter", packageName, "run", "build"]);
    run(
      "pnpm",
      ["pack", "--pack-destination", tarballs],
      join(root, "packages", packageName)
    );
  }
}

function tarballFor(packageName) {
  if (!packageNames.includes(packageName)) {
    throw new Error(`Unknown package: ${packageName}`);
  }
  const packageJson = JSON.parse(
    readFileSync(join(root, "packages", packageName, "package.json"), "utf8")
  );
  const tarball = join(tarballs, `${packageName}-${packageJson.version}.tgz`);
  if (!existsSync(tarball)) throw new Error(`Missing packed tarball: ${tarball}`);
  return tarball;
}

async function generateConsumerForms() {
  if (!skipBuild) run("pnpm", ["--filter", "el-form-mcp", "run", "build"]);
  const mcpDir = join(root, "packages", "el-form-mcp");
  const fromMcp = createRequire(join(mcpDir, "package.json"));
  const { Client } = fromMcp("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = fromMcp("@modelcontextprotocol/sdk/client/stdio.js");
  const client = new Client({ name: "el-form-package-check", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(mcpDir, "dist", "index.js")],
    stderr: "inherit",
  });
  const fields = [
    { name: "email", type: "email" }, { name: "password", type: "password" },
    { name: "seats", type: "number" }, { name: "accept", type: "checkbox" },
    { name: "role", type: "select", options: ["member", "owner"] },
    { name: "day", type: "date" }, { name: "url", type: "url", optional: true },
    { name: "phone", type: "tel", optional: true }, { name: "notes", type: "textarea", optional: true },
    { name: "nickname", type: "text", optional: true },
  ];
  try {
    await client.connect(transport);
    const forms = {};
    for (const api of ["autoform", "useform"]) {
      const result = await client.callTool({ name: "el_form_scaffold_form", arguments: { fields, api, includeTest: true } });
      const verification = result.structuredContent?.verification;
      if (
        result.isError
        || typeof result.structuredContent?.code !== "string"
        || !verification
        || typeof verification.moduleFileName !== "string"
        || typeof verification.testFileName !== "string"
        || typeof verification.testSource !== "string"
      ) {
        throw new Error("Failed to generate the " + api + " consumer fixture.");
      }
      forms[api] = { code: result.structuredContent.code, verification };
    }
    return forms;
  } finally {
    await client.close();
  }
}

function writeConsumer(versions, forms) {
  rmSync(consumer, { recursive: true, force: true });
  mkdirSync(consumer, { recursive: true });
  const localPackages = Object.fromEntries(
    packageNames.map((packageName) => [
      packageName,
      `file:${tarballFor(packageName)}`,
    ])
  );
  writeJson(join(consumer, "package.json"), {
    name: "el-form-p8-installed-consumer",
    private: true,
    type: "module",
    packageManager: "pnpm@8.15.0",
    dependencies: {
      ...localPackages,
      react: versions.react,
      "react-dom": versions.react,
      zod: versions.zod,
    },
    devDependencies: {
      "@types/react": versions.reactTypes,
      "@types/react-dom": versions.domTypes,
      typescript: versions.typescript,
      "@testing-library/react": versions.testingLibrary,
      ...verificationTestTools,
    },
    pnpm: {
      overrides: localPackages,
    },
  });
  writeJson(join(consumer, "tsconfig.json"), {
    compilerOptions: {
      strict: true,
      noEmit: true,
      jsx: "react-jsx",
      target: "ES2020",
      module: "ESNext",
      moduleResolution: "Bundler",
      skipLibCheck: true,
    },
    include: ["*.tsx", "generated/**/*.tsx"],
  });
  for (const [api, form] of Object.entries(forms)) {
    const directory = join(consumer, "generated", api);
    mkdirSync(directory, { recursive: true });
    // Keep the historic runtime/SSR fixture paths intact. The verification
    // pair lives under generated/<api>/ so both tests can import GeneratedForm.
    writeFileSync(join(consumer, api + ".tsx"), form.code);
    writeFileSync(join(directory, form.verification.moduleFileName), form.code);
    writeFileSync(join(directory, form.verification.testFileName), form.verification.testSource);
  }
  writeFileSync(
    join(consumer, "index.tsx"),
    `import { AutoForm } from "el-form-react-components";
import { AutoForm as UmbrellaAutoForm, useForm as umbrellaUseForm } from "el-form-react";
import { useForm } from "el-form-react-hooks";
import { z } from "zod";
import { schema as generated, GeneratedForm } from "./generated/autoform/GeneratedForm";

const validRole: z.output<typeof generated>["role"] = "owner";
// @ts-expect-error Only the generated options are valid submit values.
const badRole: z.output<typeof generated>["role"] = "guest";
// @ts-expect-error Field types in the callback must remain specific.
const badEmail: z.output<typeof generated>["email"] = 42;
export function GeneratedConsumer() {
  void [validRole, badRole, badEmail];
  return <GeneratedForm onSubmit={({ day, seats }) => {
    const optionalDay: string | undefined = day;
    const count: number = seats;
    void [optionalDay, count];
  }} />;
}

export type UmbrellaStyles = typeof import("el-form-react/styles.css");
export type ComponentStyles = typeof import("el-form-react-components/styles.css");

const transformed = z
  .object({ amount: z.string().min(1) })
  .transform(({ amount }) => ({ amount: Number(amount) }));

export function InferredAutoForm() {
  return (
    <AutoForm
      schema={transformed}
      initialValues={{ amount: "" }}
      onSubmit={(output) => {
        const amount: number = output.amount;
        void amount;
        // @ts-expect-error transformed output must not degrade to any
        const notAString: string = output.amount;
        void notAString;
      }}
    />
  );
}

export function InferredUseForm() {
  const form = useForm({ schema: transformed, defaultValues: { amount: "" } });
  form.handleSubmit((output) => {
    const amount: number = output.amount;
    void amount;
  });
  return null;
}

export function UmbrellaExports() {
  const form = umbrellaUseForm({ schema: transformed, defaultValues: { amount: "" } });
  form.handleSubmit((output) => {
    const amount: number = output.amount;
    void amount;
  });
  return <UmbrellaAutoForm schema={transformed} initialValues={{ amount: "" }} onSubmit={() => {}} />;
}

type RawValues = { amount: string };
const rawSchema = z.object({ amount: z.string() });

export function ExplicitRawAutoForm() {
  return (
    <AutoForm<RawValues>
      schema={rawSchema}
      initialValues={{ amount: "" }}
      onSubmit={(values) => {
        const amount: string = values.amount;
        void amount;
      }}
    >
      {(form) => {
        const amount: string = form.register("amount").value;
        void amount;
        return null;
      }}
    </AutoForm>
  );
}
`
  );
  writeFileSync(
    join(consumer, "runtime.mjs"),
    `import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AutoForm, useForm } from "el-form-react";
import { z } from "zod";

const schema = z
  .object({ amount: z.string().min(1) })
  .transform(({ amount }) => ({ amount: Number(amount) }));

const markup = renderToStaticMarkup(
  React.createElement(AutoForm, {
    schema,
    initialValues: { amount: "" },
    onSubmit: () => {},
  })
);
if (!markup.includes('name="amount"')) {
  throw new Error("Packed AutoForm did not render the transformed schema input field");
}

let captured;
function CaptureForm() {
  captured = useForm({ schema, defaultValues: { amount: "42" } });
  return null;
}
renderToStaticMarkup(React.createElement(CaptureForm));
const result = await captured.submitAsync();
if (!result.success || result.data.amount !== 42) {
  throw new Error("Packed useForm did not return decoded output: " + JSON.stringify(result));
}
console.log("runtime passed");
`
  );
}

function runGeneratedVerification() {
  for (const api of ["autoform", "useform"]) {
    run(
      "pnpm",
      [
        "exec", "vitest", "run", `generated/${api}/GeneratedForm.test.tsx`,
        "--maxWorkers=1", "--minWorkers=1",
      ],
      consumer
    );
  }
}

try {
  packPackages();
  const forms = await generateConsumerForms();
  for (const versions of consumers) {
    writeConsumer(versions, forms);
    process.stdout.write(`\n== Installed consumer: React ${versions.react}, Zod ${versions.zod}, TypeScript ${versions.typescript} ==\n`);
    run(
      "pnpm",
      [
        "install",
        ...(offline ? ["--offline"] : []),
        "--ignore-scripts",
        "--no-lockfile",
      ],
      consumer
    );
    run("pnpm", ["exec", "tsc", "--noEmit", "--project", "tsconfig.json"], consumer);
    runGeneratedVerification();
    run("node", ["runtime.mjs"], consumer);
    run("node", [join(root, "scripts", "generated-consumer-runtime.cjs"), consumer], consumer);
    if (browser) {
      run("node", [join(root, "scripts", "generated-consumer-browser.mjs"), consumer, "--browser", browser], consumer);
    }
  }
  process.stdout.write("\nParsed submit and generated form compatibility passed.\n");
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
