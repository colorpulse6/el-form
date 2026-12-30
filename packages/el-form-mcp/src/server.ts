import { createRequire } from "node:module";
import { Ajv2020 } from "ajv/dist/2020.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema, ErrorCode, GetPromptRequestSchema, ListPromptsRequestSchema,
  ListResourcesRequestSchema, ListResourceTemplatesRequestSchema, ListToolsRequestSchema,
  McpError, ReadResourceRequestSchema, type CallToolResult, type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { KNOWLEDGE, OVERVIEW, getTopic, listTopics, searchKnowledge, type Topic } from "./knowledge.js";
import { fieldSpecInputSchema, fieldsToJsonSchema, scaffoldForm, SCAFFOLD_THEMES, type ScaffoldTheme, validateFields } from "./scaffold.js";
import { scaffoldVerification } from "./scaffold-verification.js";
import { explainErrors, type AgentIssue } from "./diagnostics.js";
import { checkSchemaBounded } from "./bounded-check.js";
import { issuesFromAjv } from "./schema-check.js";

const { version } = createRequire(import.meta.url)("../package.json") as { version: string };
const emptyInput = { type: "object", properties: {}, additionalProperties: false } as const;
const apiNames = ["autoform", "useform"];
const themes = [...SCAFFOLD_THEMES];
const pathSchema = { type: "array", items: { anyOf: [{ type: "string" }, { type: "integer" }] } };
const issueProperties = {
  path: pathSchema, code: { type: "string" }, message: { type: "string" }, suggestion: { type: "string" },
};
const issueList = {
  type: "array", items: { type: "object", properties: issueProperties, required: Object.keys(issueProperties) },
};

function topicMarkdown(topic: Topic): string {
  return "# " + topic.title + "\n\n" + topic.content;
}

const topicResources = KNOWLEDGE.map(({ key, title }) => ({
  uri: "el-form://reference/" + key, name: key, title, mimeType: "text/markdown",
}));

const definitions: Tool[] = [
  {
    name: "el_form_overview",
    description: "Get the two form APIs, installation commands and a workflow for building and verifying a form.",
    inputSchema: emptyInput,
  },
  {
    name: "el_form_list_topics",
    description: "Discover the reference topics available from this installed server.",
    inputSchema: emptyInput,
  },
  {
    name: "el_form_get_topic",
    description: "Read an El Form reference topic, including schema transforms and agent workflows.",
    inputSchema: {
      type: "object", properties: { topic: { type: "string", enum: listTopics().map(t => t.key) } },
      required: ["topic"], additionalProperties: false,
    },
  },
  {
    name: "el_form_search",
    description: "Search the bundled El Form reference and return matching sections and topic keys.",
    inputSchema: {
      type: "object", properties: { query: { type: "string", pattern: "\\S" } },
      required: ["query"], additionalProperties: false,
    },
  },
  {
    name: "el_form_scaffold_form",
    description: "Generate a typed React component, its Zod schema and an input JSON Schema from named fields. Read response.structuredContent in SDK clients. Set includeTest for a runnable Vitest and Testing Library test. Pass the returned schema to el_form_validate_schema.",
    inputSchema: {
      type: "object",
      properties: {
        fields: fieldSpecInputSchema,
        api: { type: "string", enum: apiNames, default: "autoform" },
        theme: { type: "string", enum: themes, description: "AutoForm style preset." },
        includeTest: { type: "boolean", default: false, description: "Include a consumer test and replayable samples." },
      },
      required: ["fields"], additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: {
        api: { type: "string", enum: apiNames }, theme: { type: "string", enum: themes },
        code: { type: "string" }, schema: { type: "object" },
        verification: {
          type: "object",
          properties: {
            moduleFileName: { const: "GeneratedForm.tsx" }, testFileName: { const: "GeneratedForm.test.tsx" },
            testSource: { type: "string" }, validSample: { type: "object" }, invalidSample: { type: "object" },
          },
          required: ["moduleFileName", "testFileName", "testSource", "validSample"], additionalProperties: false,
        },
      },
      required: ["api", "code", "schema"], additionalProperties: false,
    },
  },
  {
    name: "el_form_validate_schema",
    description: "Check a JSON Schema, optionally against one sample, locally. Supports Draft 2020-12 and Draft-07. Returns paths and repair suggestions. Use TypeScript and a submit test for custom Zod transforms.",
    inputSchema: {
      type: "object",
      properties: {
        schema: { anyOf: [{ type: "object" }, { type: "boolean" }], description: "A JSON Schema document, including the schema returned by scaffold." },
        sample: { description: "Optional example JSON value. Omit to check only the schema." },
      },
      required: ["schema"], additionalProperties: false,
    },
    outputSchema: {
      type: "object",
      properties: { valid: { type: "boolean" }, stage: { type: "string", enum: ["schema", "sample"] }, issues: issueList },
      required: ["valid", "stage", "issues"], additionalProperties: false,
    },
  },
  {
    name: "el_form_explain_validation_error",
    description: "Turn El Form's flat errors map, or validation issues from Zod or the schema checker, into field paths and suggested fixes. Pass Zod's error.issues unchanged: details such as minimum, expected and options make the suggestions specific. Send one of errors or issues.",
    inputSchema: {
      type: "object",
      properties: {
        errors: { type: "object", additionalProperties: { type: "string" } },
        issues: {
          type: "array",
          items: { type: "object", properties: issueProperties, required: ["path", "message"] },
        },
      },
      oneOf: [{ required: ["errors"] }, { required: ["issues"] }], additionalProperties: false,
    },
    outputSchema: {
      type: "object", properties: { issues: issueList }, required: ["issues"], additionalProperties: false,
    },
  },
];

const diagnosticOutput = {
  type: "object",
  properties: { issues: issueList },
  required: ["issues"],
  additionalProperties: false,
} as const;

export const TOOLS: Tool[] = definitions.map(tool => ({
  ...tool,
  // Clients validate structuredContent even for an isError tool result.
  ...(tool.outputSchema && {
    outputSchema: { type: "object", anyOf: [tool.outputSchema, diagnosticOutput] },
  }),
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));

// Compile the server's fixed argument contracts once. The schema checker deals
// separately with the documents and samples supplied by callers.
const ajv = new Ajv2020({ allErrors: true, strictRequired: false });
const checkArguments = new Map(TOOLS.map(tool => [tool.name, ajv.compile(tool.inputSchema)]));

function result(data: Record<string, unknown>, message = JSON.stringify(data), isError = false): CallToolResult {
  return { content: [{ type: "text", text: message }], structuredContent: data, isError };
}

function requestErrors(issues: AgentIssue[]): CallToolResult {
  return result({ issues }, JSON.stringify({ issues }), true);
}

async function callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  const check = checkArguments.get(name);
  if (!check) throw new McpError(ErrorCode.InvalidParams, "Unknown tool: " + name);
  if (name === "el_form_get_topic" && typeof args.topic === "string") {
    args = { ...args, topic: args.topic.trim().toLowerCase() };
  }
  if (!check(args)) return requestErrors(issuesFromAjv(check.errors ?? [], args));

  switch (name) {
    case "el_form_overview":
      return result({ overview: OVERVIEW }, OVERVIEW);
    case "el_form_list_topics": {
      const topics = listTopics();
      return result({ topics }, topics.map(t => "- " + t.key + ": " + t.title).join("\n"));
    }
    case "el_form_get_topic": {
      const topic = getTopic(args.topic as string)!;
      return result({ ...topic }, topicMarkdown(topic));
    }
    case "el_form_search": {
      const hits = searchKnowledge((args.query as string).trim());
      return result({ hits }, hits.length
        ? hits.map(h => "## " + h.title + " (" + h.key + ")\n\n" + h.snippet).join("\n\n---\n\n")
        : "No matches. Try el_form_list_topics.");
    }
    case "el_form_scaffold_form": {
      const checked = validateFields(args.fields);
      if (!checked.ok) return requestErrors(checked.issues.map(issue => ({ ...issue, path: ["fields", ...issue.path] })));
      const api = args.api === "useform" ? "useform" : "autoform";
      const theme = (args.theme ?? "default") as ScaffoldTheme;
      if (api === "useform" && args.theme !== undefined) {
        return requestErrors([{
          path: ["theme"], code: "unsupported_theme", message: "Theme presets apply to AutoForm.",
          suggestion: "Choose autoform for a preset or omit theme and style the generated controls.",
        }]);
      }
      const code = scaffoldForm(checked.fields, api, api === "autoform" ? theme : undefined);
      const verification = args.includeTest ? scaffoldVerification(checked.fields, api) : undefined;
      const data = {
        api, ...(api === "autoform" ? { theme } : {}), code, schema: fieldsToJsonSchema(checked.fields),
        ...(verification && { verification }),
      };
      // Keep fenced TSX as the first block for existing text-only MCP clients.
      const component = "```tsx\n" + code + "\n```";
      if (!verification) return result(data, component);
      return result(data, component + "\n\n" + verification.testFileName + "\n```tsx\n" + verification.testSource + "\n```");
    }
    case "el_form_validate_schema": {
      const check = await checkSchemaBounded(args.schema, args.sample);
      return check.completed ? result({ ...check.result }) : requestErrors([check.issue]);
    }
    case "el_form_explain_validation_error": {
      const explanation = explainErrors(args);
      return explanation.ok ? result({ issues: explanation.issues }) : requestErrors(explanation.issues);
    }
    default:
      throw new McpError(ErrorCode.InternalError, "Tool handler missing: " + name);
  }
}

const workflowPrompt = {
  name: "el_form_build_and_verify",
  description: "Build a typed form and verify both its valid and invalid submission paths.",
  arguments: [{ name: "task", description: "The form and user behavior to implement.", required: true }],
};

export function createServer(): Server {
  const server = new Server({ name: "el-form-mcp", version }, { capabilities: { tools: {}, prompts: {}, resources: {} } });
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: topicResources }));
  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({ resourceTemplates: [] }));
  server.setRequestHandler(ReadResourceRequestSchema, async ({ params: { uri } }) => {
    const resource = topicResources.find(entry => entry.uri === uri);
    if (!resource) throw new McpError(-32002, "Unknown El Form reference", { uri });
    return { contents: [{ uri, mimeType: resource.mimeType, text: topicMarkdown(getTopic(resource.name)!) }] };
  });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => callTool(params.name, params.arguments ?? {}));
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: [workflowPrompt] }));
  server.setRequestHandler(GetPromptRequestSchema, async ({ params }) => {
    if (params.name !== workflowPrompt.name || !params.arguments?.task?.trim()) {
      throw new McpError(ErrorCode.InvalidParams, "Use el_form_build_and_verify with a non-empty task.");
    }
    const text = [
      params.arguments.task,
      "Use el_form_get_topic with agent-workflow, then el_form_scaffold_form with includeTest: true for the requested fields.",
      "Read response.structuredContent for code, schema and verification. The text content is a fenced source preview.",
      "Check the returned schema against one valid and one invalid sample with el_form_validate_schema.",
      "Read the paths and messages with el_form_explain_validation_error. Apply the smallest correction and check again.",
      "Compile the generated TSX in the target application. Submit the real rendered form, assert the callback payload, and show the invalid field's message.",
    ].join("\n\n");
    return { messages: [{ role: "user", content: { type: "text", text } }] };
  });
  return server;
}
