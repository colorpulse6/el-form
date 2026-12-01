import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const fixture = process.argv[2] ? resolve(process.argv[2]) : new URL("../evals/reference-discovery.json", import.meta.url);
const questions = JSON.parse(await readFile(fixture, "utf8"));
if (!Array.isArray(questions) || !questions.length || questions.some(row =>
  typeof row?.question !== "string" || !row.question.trim() || typeof row.topic !== "string" || !row.topic.trim()
)) {
  throw new Error("Use a nonempty JSON array of { question, topic } pairs.");
}

const client = new Client({ name: "el-form-reference-evaluation", version: "1.0.0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL("../dist/index.js", import.meta.url))],
  stderr: "inherit",
});

async function call(name, args = {}) {
  const response = await client.callTool({ name, arguments: args });
  if (response.isError || !response.structuredContent) throw new Error("Invalid response from " + name);
  return response.structuredContent;
}

try {
  await client.connect(transport);
  const { topics } = await call("el_form_list_topics");
  const keys = new Set(topics.map(topic => topic.key));
  const results = [];
  for (const { question, topic } of questions) {
    if (!keys.has(topic)) throw new Error("Unknown expected topic: " + topic);
    const { hits } = await call("el_form_search", { query: question });
    const rank = hits.findIndex(hit => hit.key === topic) + 1;
    results.push({ question, expected: topic, returned: hits.map(hit => hit.key), rank: rank || null });
  }
  const first = results.filter(result => result.rank === 1).length;
  const topThree = results.filter(result => result.rank !== null && result.rank <= 3).length;
  console.log(JSON.stringify({ count: results.length, first, topThree, results }, null, 2));
} finally {
  await client.close();
}
