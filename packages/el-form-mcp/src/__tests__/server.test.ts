import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { checkSchemaBounded } from "../bounded-check.js";
import { createServer } from "../server.js";
import type { ScaffoldVerification } from "../scaffold-verification.js";

// End-to-end: drive the real MCP server through a client over an in-memory
// transport, so the tool wiring (schemas, dispatch, results) is exercised.
let client: Client;

beforeAll(async () => {
  const server = createServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: "test", version: "0.0.0" }, { capabilities: {} });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
});

afterAll(async () => {
  await client.close();
});

function firstText(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const first = Array.isArray(result.content) ? result.content[0] : undefined;
  if (first?.type !== "text") throw new Error("Missing text response");
  return first.text;
}

describe("el-form-mcp server", () => {
  it("advertises documentation, scaffolding and verification tools", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        "el_form_explain_validation_error",
        "el_form_validate_schema",
        "el_form_get_topic",
        "el_form_list_topics",
        "el_form_overview",
        "el_form_scaffold_form",
        "el_form_search",
      ].sort()
    );
  });

  it("exposes the installed topics as attachable reference resources", async () => {
    expect(client.getServerCapabilities()?.resources).toEqual({});
    const listed = await client.callTool({ name: "el_form_list_topics", arguments: {} });
    const { topics } = listed.structuredContent as { topics: { key: string; title: string }[] };
    const { resources, nextCursor } = await client.listResources();
    expect(nextCursor).toBeUndefined();
    expect(resources).toEqual(topics.map(({ key, title }) => ({
      uri: "el-form://reference/" + key, name: key, title, mimeType: "text/markdown",
    })));
    for (const resource of resources) {
      const doc = await client.callTool({ name: "el_form_get_topic", arguments: { topic: resource.name } });
      expect((await client.readResource({ uri: resource.uri })).contents).toEqual([{
        uri: resource.uri, mimeType: "text/markdown", text: firstText(doc),
      }]);
    }
    expect((await client.listResourceTemplates()).resourceTemplates).toEqual([]);
  });

  it("returns a missing-resource error for unknown references and accepts the next valid read", async () => {
    const uri = "el-form://reference/unavailable-topic";
    await expect(client.readResource({ uri })).rejects.toMatchObject({ code: -32002, data: { uri } });
    const { contents } = await client.readResource({ uri: "el-form://reference/schema-transforms" });
    expect(contents[0]).toMatchObject({ text: expect.stringContaining("Schema input and parsed output") });
  });

  it("el_form_overview describes both APIs", async () => {
    const res = await client.callTool({ name: "el_form_overview", arguments: {} });
    const text = firstText(res);
    expect(text).toContain("AutoForm");
    expect(text).toContain("useForm");
  });

  it("el_form_get_topic returns a known topic", async () => {
    const res = await client.callTool({
      name: "el_form_get_topic",
      arguments: { topic: "autoform" },
    });
    expect(firstText(res)).toContain("AutoForm");
    expect(res.isError).toBeFalsy();
  });

  it("advertises and generates each built-in AutoForm preset over MCP", async () => {
    const { tools } = await client.listTools();
    const scaffold = tools.find(tool => tool.name === "el_form_scaffold_form");
    expect(scaffold?.description).toContain("response.structuredContent");
    const themes = ["default", "minimal", "dark", "card", "inline", "dense"];
    expect(scaffold?.inputSchema.properties?.theme).toMatchObject({ enum: themes });
    for (const theme of themes) {
      const result = await client.callTool({
        name: "el_form_scaffold_form",
        arguments: { fields: [{ name: "guest" }], api: "autoform", theme },
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({ api: "autoform", theme });
    }
  });

  it("offers a replayable test on request and preserves the default response", async () => {
    const args = { fields: [{ name: "email", type: "email" }], theme: "dense" };
    const first = await client.callTool({ name: "el_form_scaffold_form", arguments: args });
    expect(first.structuredContent).not.toHaveProperty("verification");
    const withTest = await client.callTool({ name: "el_form_scaffold_form", arguments: { ...args, includeTest: true } });
    expect(withTest.isError).toBeFalsy();
    const { code, schema, verification } = withTest.structuredContent as {
      code: string; schema: object; verification: ScaffoldVerification;
    };
    expect(first.structuredContent).toMatchObject({ code });
    expect(verification.invalidSample).toBeDefined();
    expect(verification.testSource).toContain("GeneratedForm");
    expect(firstText(withTest)).toContain(verification.testSource);
    for (const [sample, expected] of [[verification.validSample, true], [verification.invalidSample, false]] as const) {
      const check = await client.callTool({
        name: "el_form_validate_schema", arguments: { schema, sample },
      });
      expect(check.structuredContent).toMatchObject({ valid: expected });
    }
    const invalidOption = await client.callTool({
      name: "el_form_scaffold_form", arguments: { ...args, includeTest: "yes" },
    });
    expect(invalidOption.isError).toBe(true);
  });

  it("el_form_get_topic flags an unknown topic", async () => {
    const res = await client.callTool({
      name: "el_form_get_topic",
      arguments: { topic: "not-a-real-topic" },
    });
    expect(res.isError).toBe(true);
  });

  it("el_form_scaffold_form generates AutoForm code", async () => {
    const res = await client.callTool({
      name: "el_form_scaffold_form",
      arguments: {
        api: "autoform",
        fields: [{ name: "email", type: "email" }],
      },
    });
    const text = firstText(res);
    expect(text).toContain("<AutoForm");
    expect(text).toContain("z.string().email(");
  });

  it("el_form_scaffold_form rejects an empty field list", async () => {
    const res = await client.callTool({
      name: "el_form_scaffold_form",
      arguments: { fields: [] },
    });
    expect(res.isError).toBe(true);
  });
});

describe("agent verification workflow", () => {
  it("scaffolds a themed form, checks a sample and explains the failure", async () => {
    const generated = await client.callTool({
      name: "el_form_scaffold_form",
      arguments: { fields: [{ name: "role", type: "select", options: ["owner", "member"] }], theme: "dark" },
    });
    expect(generated.isError).toBeFalsy();
    expect(generated.structuredContent).toMatchObject({ api: "autoform", theme: "dark" });
    const result = generated.structuredContent as { code: string; schema: object };
    expect(result.code).toContain('theme="dark"');
    const bad = await client.callTool({
      name: "el_form_validate_schema",
      arguments: { schema: result.schema, sample: { role: "guest" } },
    });
    expect(bad.isError).toBeFalsy();
    expect(bad.structuredContent).toMatchObject({
      valid: false, stage: "sample", issues: [expect.objectContaining({ path: ["role"] })],
    });
    const explanation = await client.callTool({
      name: "el_form_explain_validation_error",
      arguments: { issues: (bad.structuredContent as { issues: unknown[] }).issues },
    });
    expect(explanation.structuredContent).toMatchObject({
      issues: [expect.objectContaining({ path: ["role"], suggestion: expect.stringContaining('"member"') })],
    });
    const fixed = await client.callTool({
      name: "el_form_validate_schema",
      arguments: { schema: result.schema, sample: { role: "owner" } },
    });
    expect(fixed.structuredContent).toEqual({ valid: true, stage: "sample", issues: [] });
  });

  it("returns machine-readable diagnostics for malformed calls", async () => {
    for (const args of [
      { fields: [{ name: "x" }], api: "useFormTypo" },
      { fields: [{ name: "x" }], api: "useform", theme: "dark" },
      { fields: [{ name: "x" }, { name: "x" }] },
    ]) {
      const result = await client.callTool({ name: "el_form_scaffold_form", arguments: args });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        issues: [expect.objectContaining({ code: expect.any(String), path: expect.any(Array), suggestion: expect.any(String) })],
      });
    }
  });

  it("offers a reusable prompt with the same tool names the server advertises", async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map(prompt => prompt.name)).toContain("el_form_build_and_verify");
    const prompt = await client.getPrompt({ name: "el_form_build_and_verify", arguments: { task: "An order form" } });
    const message = prompt.messages[0].content;
    expect(message.type === "text" && message.text).toContain("An order form");
    expect(message.type === "text" && message.text).toContain("el_form_validate_schema");
    expect(message.type === "text" && message.text).toContain("response.structuredContent");
  });
});

describe("schema checks that cannot finish", () => {
  const check = (args: Record<string, unknown>) =>
    client.callTool({ name: "el_form_validate_schema", arguments: args });

  it("stops catastrophic patterns while other requests are still answered", async () => {
    let settled = false;
    const slow = check({ schema: { type: "string", pattern: "^(a+)+$" }, sample: "a".repeat(40) + "!" })
      .finally(() => { settled = true; });
    const overview = await client.callTool({ name: "el_form_overview", arguments: {} });
    expect(overview.isError).toBeFalsy();
    expect(settled).toBe(false);

    const stopped = await slow;
    expect(stopped.isError).toBe(true);
    expect(stopped.structuredContent).toMatchObject({ issues: [expect.objectContaining({ code: "check_timeout" })] });

    const next = await check({ schema: { type: "string", pattern: "^a+$" }, sample: "aaa" });
    expect(next.structuredContent).toEqual({ valid: true, stage: "sample", issues: [] });
  }, 20_000);

  it("reports a check that crashes instead of failing the server", async () => {
    let sample: unknown = {};
    for (let depth = 0; depth < 20_000; depth++) sample = { child: sample };
    const crashed = await checkSchemaBounded({ properties: { child: { $ref: "#" } } }, sample);
    expect(crashed).toMatchObject({ completed: false, issue: { code: "check_failed" } });
  });
});

describe("published documentation contracts", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  it("keeps the registry metadata in step with the npm package", () => {
    const { name, version, mcpName } = JSON.parse(read("../../package.json"));
    expect(JSON.parse(read("../../server.json"))).toMatchObject({
      name: mcpName, version, packages: [{ registryType: "npm", identifier: name, version }],
    });
  });

  const documents = [
    read("../../README.md"),
    read("../../../../docs/docs/tools/mcp-server.md"),
    read("../../../../docs/static/llms-full.txt"),
  ];
  it("documents each advertised tool and prompt in all three references", async () => {
    const { tools } = await client.listTools();
    const { prompts } = await client.listPrompts();
    for (const { name } of [...tools, ...prompts]) {
      for (const document of documents) expect(document).toContain(name);
    }
  });

  it("runs the guide's JSON examples against the installed tool contract", async () => {
    const guide = read("../../../../docs/docs/guides/ai-agents.md");
    const examples = [...guide.matchAll(/```json\n([\s\S]*?)\n```/g)].map(match => JSON.parse(match[1]));
    expect(examples.length).toBe(2);
    const scaffold = await client.callTool({ name: "el_form_scaffold_form", arguments: examples[0] });
    expect(scaffold.isError).toBeFalsy();
    const schema = (scaffold.structuredContent as { schema: object }).schema;
    const check = (sample: object) => client.callTool({ name: "el_form_validate_schema", arguments: { schema, sample } });
    expect((await check(examples[1])).structuredContent).toMatchObject({
      valid: false, stage: "sample", issues: [expect.objectContaining({ path: ["role"] })],
    });
    expect((await check({ ...examples[1], role: "member" })).structuredContent)
      .toEqual({ valid: true, stage: "sample", issues: [] });
  });
});
