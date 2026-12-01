#!/usr/bin/env node

/**
 * Exercises the MCP exactly as an agent consumer receives it: from a packed
 * production install and over stdio. This catches omitted runtime files,
 * dependency mistakes, and protocol wiring that in-memory server tests miss.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const packageDir = join(root, "packages", "el-form-mcp");
const packageJson = JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
const scratch = mkdtempSync(join(tmpdir(), "el-form-mcp-consumer-"));
const tarballs = join(scratch, "tarballs");
const consumer = join(scratch, "consumer");
const tarball = join(tarballs, `el-form-mcp-${packageJson.version}.tgz`);
const skipBuild = process.argv.includes("--skip-build");
const offline = process.argv.includes("--offline");

function run(command, args, cwd = root, env = process.env) {
  process.stdout.write(`\n$ ${command} ${args.join(" ")}\n`);
  execFileSync(command, args, { cwd, env, stdio: "inherit" });
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeClient() {
  writeFileSync(
    join(consumer, "client.mjs"),
    `import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { fieldsToJsonSchema, scaffoldForm, SCAFFOLD_THEMES, validateFields } from "el-form-mcp/scaffold";
import { checkSchema } from "el-form-mcp/validate";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = process.cwd();
const installed = join(root, "node_modules", "el-form-mcp");
const metadata = JSON.parse(readFileSync(join(installed, "package.json"), "utf8"));
assert.equal(metadata.version, process.env.EXPECTED_MCP_VERSION);
const bin = join(root, "node_modules", ".bin", "el-form-mcp");
assert.ok(existsSync(bin), "packed MCP must expose its executable bin");

const transport = new StdioClientTransport({ command: bin, args: [], cwd: root, stderr: "pipe" });
const client = new Client({ name: "el-form-mcp-production-consumer", version: "1.0.0" }, { capabilities: {} });
let connected = false;
let childPid;

try {
  await client.connect(transport);
  connected = true;
  childPid = transport.pid;
  assert.equal(client.getServerVersion()?.version, metadata.version);

  const { tools } = await client.listTools();
  const names = tools.map((tool) => tool.name);
  for (const name of ["el_form_scaffold_form", "el_form_validate_schema", "el_form_explain_validation_error"]) {
    assert.ok(names.includes(name), "installed server must advertise " + name);
  }

  const { resources } = await client.listResources();
  const transformGuide = resources.find((resource) => resource.uri === "el-form://reference/schema-transforms");
  assert.ok(transformGuide, "an installed client can attach the schema-transform guide");
  const { contents } = await client.readResource({ uri: transformGuide.uri });
  const sameTopic = await client.callTool({ name: "el_form_get_topic", arguments: { topic: transformGuide.name } });
  assert.equal(contents[0].text, sameTopic.content[0].text);
  assert.equal(contents[0].mimeType, "text/markdown");

  const { prompts } = await client.listPrompts();
  assert.ok(prompts.some((prompt) => prompt.name === "el_form_build_and_verify"));
  const prompt = await client.getPrompt({ name: "el_form_build_and_verify", arguments: { task: "A member role form" } });
  assert.ok(prompt.messages.some((message) => message.content.type === "text" && message.content.text.includes("el_form_validate_schema")));

  const scaffolded = await client.callTool({
    name: "el_form_scaffold_form",
    arguments: { fields: [{ name: "role", type: "select", options: ["owner", "member"] }], theme: "minimal" },
  });
  assert.equal(scaffolded.isError, false);
  const generated = scaffolded.structuredContent;
  const spec = validateFields([{ name: "role", type: "select", options: ["owner", "member"] }]);
  assert.equal(spec.ok, true);
  assert.ok(SCAFFOLD_THEMES.includes("minimal"));
  assert.deepEqual(fieldsToJsonSchema(spec.fields), generated.schema);
  assert.equal(scaffoldForm(spec.fields, "autoform", "minimal"), generated.code);
  assert.equal(generated.api, "autoform");
  assert.equal(generated.theme, "minimal");
  assert.equal(typeof generated.code, "string");
  assert.ok(generated.code.includes("<AutoForm"));
  assert.equal(typeof generated.schema, "object");
  assert.equal(generated.verification, undefined);
  const verified = await client.callTool({
    name: "el_form_scaffold_form",
    arguments: { fields: spec.fields, api: "autoform", theme: "minimal", includeTest: true },
  });
  assert.equal(verified.isError, false);
  assert.equal(verified.structuredContent.code, generated.code);
  assert.equal(verified.structuredContent.verification.testFileName, "GeneratedForm.test.tsx");
  assert.deepEqual(verified.structuredContent.verification.validSample, { role: "member" });

  const invalid = await client.callTool({
    name: "el_form_validate_schema",
    arguments: { schema: generated.schema, sample: { role: "guest" } },
  });
  assert.equal(invalid.isError, false);
  assert.equal(invalid.structuredContent.valid, false);
  assert.deepEqual(checkSchema(generated.schema, { role: "guest" }), invalid.structuredContent);
  assert.equal(invalid.structuredContent.stage, "sample");
  assert.ok(invalid.structuredContent.issues.some((issue) => issue.path.join(".") === "role"));

  const explained = await client.callTool({
    name: "el_form_explain_validation_error",
    arguments: { issues: invalid.structuredContent.issues },
  });
  assert.equal(explained.isError, false);
  assert.ok(explained.structuredContent.issues.every((issue) => typeof issue.suggestion === "string" && issue.suggestion.length > 0));

  const fixed = await client.callTool({
    name: "el_form_validate_schema",
    arguments: { schema: generated.schema, sample: { role: "owner" } },
  });
  assert.deepEqual(fixed.structuredContent, { valid: true, stage: "sample", issues: [] });
} finally {
  if (connected) await client.close();
  else await transport.close();
}

if (childPid !== undefined) {
  await new Promise((resolve) => setTimeout(resolve, 25));
  try {
    process.kill(childPid, 0);
    throw new Error("Installed MCP child did not exit after client.close()");
  } catch (error) {
    if (error?.code !== "ESRCH") throw error;
  }
}

console.log("installed MCP consumer workflow passed");
`
  );
}

try {
  mkdirSync(tarballs, { recursive: true });
  mkdirSync(consumer, { recursive: true });
  if (!skipBuild) run("pnpm", ["--filter", "el-form-mcp", "run", "build"]);
  run("pnpm", ["pack", "--pack-destination", tarballs], packageDir);
  if (!existsSync(tarball)) throw new Error(`Missing packed tarball: ${tarball}`);

  writeJson(join(consumer, "package.json"), {
    name: "el-form-mcp-production-consumer",
    private: true,
    type: "module",
    packageManager: "pnpm@8.15.0",
    dependencies: {
      "@modelcontextprotocol/sdk": packageJson.dependencies["@modelcontextprotocol/sdk"],
      "el-form-mcp": `file:${tarball}`,
      // The SDK declares Zod as a peer. Keep the repository's locked version
      // so a populated local store can run the clean-room check offline.
      zod: "3.25.76",
    },
  });
  writeClient();
  const installArgs = ["install", "--prod", "--ignore-scripts", "--no-lockfile"];
  if (offline) installArgs.push("--offline");
  run("pnpm", installArgs, consumer);
  run(process.execPath, ["client.mjs"], consumer, {
    ...process.env,
    EXPECTED_MCP_VERSION: packageJson.version,
  });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
