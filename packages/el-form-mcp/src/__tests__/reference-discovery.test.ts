import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTopic, listTopics, searchKnowledge } from "../knowledge.js";

// These fixed questions exercise natural language and API names copied from
// code. A password question is also a reasonable match for general validation.
const tasks: Array<[query: string, topic: string, maximumRank: number]> = [
  ["How do I install the hooks package?", "installation", 1],
  ["Which npm package includes both hooks and components?", "installation", 1],
  ["How can I change my AutoForm theme?", "autoform", 1],
  ["How do I use my own layout and register inputs?", "useform", 1],
  ["How do I check a field asynchronously?", "validation", 1],
  ["Where should I put an error returned by my server?", "error-handling", 1],
  ["Can I share a form with a nested child component?", "reusability", 1],
  ["How do I specify the choices for a select?", "field-types", 1],
  ["What is the difference between z.input and z.output?", "schema-transforms", 1],
  ["How do I save a record without losing dirty fields when a query refetches?", "react-query", 1],
  ["How can an agent generate and verify a form?", "agent-workflow", 1],
  ["Which validation rules make a password invalid?", "field-types", 2],
  ["useFormContext()", "reusability", 1],
  ["setError / clearErrors", "error-handling", 1],
  ["useForm({ schema }) transform output", "schema-transforms", 1],
  ["el_form_build_and_verify", "agent-workflow", 1],
  ["How do I reorder repeating line items with useFieldArray?", "field-arrays", 1],
  ["How can I run the generated submission test in my application?", "agent-workflow", 1],
];

// This second set was written independently, before its author saw any
// rankings. Multiple topic keys can be reasonable answers to one task.
const independent: Array<{ query: string; accepted: string[] }> = JSON.parse(
  readFileSync(new URL("./fixtures/reference-questions.json", import.meta.url), "utf8")
);

describe("bundled MCP reference discovery", () => {
  it.each(tasks)("finds the reference for %s", (query, topic, maximumRank) => {
    expect(searchKnowledge(query).slice(0, maximumRank).map(hit => hit.key)).toContain(topic);
  });

  it.each(independent)("returns a suitable topic within three results for $query", ({ query, accepted }) => {
    expect(searchKnowledge(query).slice(0, 3).some(hit => accepted.includes(hit.key))).toBe(true);
  });

  it("returns a readable key and an excerpt from the same reference", () => {
    const [hit] = searchKnowledge("setError()");
    const excerpt = hit.snippet.replace(/^\.\.\.|\.\.\.$/g, "");
    expect(hit.key).toBe("error-handling");
    expect(excerpt).toContain("setError");
    expect(getTopic(hit.key)?.content).toContain(excerpt);
  });

  it("can find each listed key and ignores duplicate words and punctuation", () => {
    for (const { key } of listTopics()) expect(searchKnowledge(key)[0]?.key).toBe(key);
    expect(searchKnowledge("setError, setError()")).toEqual(searchKnowledge("setError"));
    expect(searchKnowledge("what is the ???")).toEqual([]);
  });
});
