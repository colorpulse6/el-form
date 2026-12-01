import { describe, it, expect } from "vitest";
import {
  OVERVIEW,
  KNOWLEDGE,
  listTopics,
  getTopic,
  searchKnowledge,
} from "../knowledge.js";

describe("knowledge base", () => {
  it("exposes a non-empty overview mentioning both APIs", () => {
    expect(OVERVIEW).toContain("AutoForm");
    expect(OVERVIEW).toContain("useForm");
  });

  it("lists every topic with key + title", () => {
    const topics = listTopics();
    expect(topics.length).toBe(KNOWLEDGE.length);
    for (const t of topics) {
      expect(t.key).toBeTruthy();
      expect(t.title).toBeTruthy();
    }
  });

  it("fetches a topic by key (case-insensitive, trimmed)", () => {
    expect(getTopic("autoform")?.title).toBe("AutoForm");
    expect(getTopic("  AutoForm  ")?.title).toBe("AutoForm");
  });

  it("returns undefined for an unknown topic", () => {
    expect(getTopic("does-not-exist")).toBeUndefined();
  });
});

describe("searchKnowledge", () => {
  it("ranks the most relevant topic first", () => {
    const hits = searchKnowledge("async validation");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].snippet.toLowerCase()).toContain("async");
  });

  it("returns hits with a key, title, and snippet", () => {
    const [hit] = searchKnowledge("autoform");
    expect(hit).toMatchObject({
      key: expect.any(String),
      title: expect.any(String),
      snippet: expect.any(String),
    });
  });

  it("returns nothing for an empty query or no match", () => {
    expect(searchKnowledge("")).toEqual([]);
    expect(searchKnowledge("zzzzzznotarealterm")).toEqual([]);
  });

  it("caps results at 4", () => {
    expect(searchKnowledge("form").length).toBeLessThanOrEqual(4);
  });

  it.each([
    ["I am setting up my first schema-driven React form. Which package should I install?", "installation"],
    ["Should I use a generated automatic layout or write a manual layout for custom controls?", "autoform"],
    ["How should an asynchronous username availability check behave before save?", "validation"],
    ["How can several forms share a theme and component mapping?", "autoform"],
    ["How do I map a fetched server record into editable values before saving it?", "react-query"],
  ])("ranks a general question about %s with the relevant topic first", (query, topic) => {
    expect(searchKnowledge(query)[0]?.key).toBe(topic);
  });

  it.each([
    ["Our product editor has a bespoke two-column page, a conditional price widget, and its own keyboard behavior. Which form API should own that markup?", "useform"],
    ["Before an account can be saved, a remote service must confirm the requested username is available and return feedback while the check is pending.", "validation"],
    ["A fetched customer record has server-only fields, but the editor needs mapped editable values before a mutation returns the canonical saved customer.", "react-query"],
  ])("keeps the main intent ahead of incidental context for %s", (query, topic) => {
    expect(searchKnowledge(query)[0]?.key).toBe(topic);
  });

  it.each([
    ["Our backend shares a JSON Schema with a CLI. Does passing that file to the React renderer create every customer control, including a conditional company section?", "autoform"],
    ["A checkout page has a top error notice, but each invalid input also needs a linked screen-reader message. Which reference explains both pieces?", "error-handling"],
    ["The amount editor holds strings so users can clear it. How do we validate it and submit cents, or null for an empty value?", "schema-transforms"],
  ])("keeps corrective guidance discoverable for %s", (query, topic) => {
    expect(searchKnowledge(query)[0]?.key).toBe(topic);
  });

  it("states the portable-schema and application-wiring boundaries", () => {
    expect(getTopic("validation")?.content).toContain("does not automatically become a React schema");
    expect(getTopic("reusability")?.content).toContain("does not supply drag-and-drop behavior by itself");
  });
});
