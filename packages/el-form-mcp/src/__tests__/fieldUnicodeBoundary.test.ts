import { Ajv } from "ajv";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { fieldSpecInputSchema, validateFields } from "../fields.js";
import { createServer } from "../server.js";

const acceptsWireInput = new Ajv().compile(fieldSpecInputSchema);

function labelFields(value: string) {
  return [{ name: "displayName", label: value }];
}

function optionFields(value: string) {
  return [{ name: "role", type: "select", options: [value] }];
}

async function scaffoldThroughServer(fields: unknown) {
  const server = createServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "unicode-boundary", version: "0.0.0" }, { capabilities: {} });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    return await client.callTool({ name: "el_form_scaffold_form", arguments: { fields } });
  } finally {
    await client.close();
  }
}

describe("field description Unicode boundaries", () => {
  it.each([
    ["label", labelFields],
    ["select option", optionFields],
  ] as const)("keeps %s at the JSON Schema Unicode code-point boundary", (_kind, makeFields) => {
    const emoji120 = "😀".repeat(120);
    const emoji121 = "😀".repeat(121);
    // 58 emoji (116 UTF-16 units), a combining pair, and 60 ASCII characters.
    const mixed120 = "😀".repeat(58) + "e\u0301" + "a".repeat(60);
    const mixed121 = mixed120 + "e";

    expect(emoji120.length).toBe(240);
    expect([...emoji120]).toHaveLength(120);
    expect([...mixed120]).toHaveLength(120);
    expect(acceptsWireInput(makeFields(emoji120))).toBe(true);
    expect(validateFields(makeFields(emoji120)).ok).toBe(true);
    expect(acceptsWireInput(makeFields(mixed120))).toBe(true);
    expect(validateFields(makeFields(mixed120)).ok).toBe(true);

    expect(acceptsWireInput(makeFields(emoji121))).toBe(false);
    expect(validateFields(makeFields(emoji121)).ok).toBe(false);
    expect(acceptsWireInput(makeFields(mixed121))).toBe(false);
    expect(validateFields(makeFields(mixed121)).ok).toBe(false);
  });

  it.each([
    ["label", labelFields],
    ["select option", optionFields],
  ] as const)("keeps whitespace-only %s as a separately rejected semantic value", (_kind, makeFields) => {
    const fields = makeFields("   ");

    // The portable input schema checks only wire shape. The tool has the
    // documented stricter semantic rule that visible labels and options need
    // non-whitespace content, after which it stores a trimmed value.
    expect(acceptsWireInput(fields)).toBe(true);
    expect(validateFields(fields)).toEqual(expect.objectContaining({ ok: false }));
  });

  it("uses the same boundaries through the exposed MCP tool", async () => {
    await expect(scaffoldThroughServer(labelFields("😀".repeat(120)))).resolves.toMatchObject({ isError: false });
    await expect(scaffoldThroughServer(labelFields("😀".repeat(121)))).resolves.toMatchObject({ isError: true });
    await expect(scaffoldThroughServer(optionFields("   "))).resolves.toMatchObject({ isError: true });
  });
});
