import { describe, expect, it } from "vitest";
import { PLAYGROUND_EXAMPLES, exampleForLocation, exampleLink } from "./registry";

describe("playground links", () => {
  it("starts with an offline example when the selection is missing or unknown", () => {
    expect(exampleForLocation("", "").id).toBe("schema-transforms");
    expect(exampleForLocation("?example=missing", "#other").kind).toBe("local");
  });

  it("resolves every current link and legacy example hash", () => {
    const ids = PLAYGROUND_EXAMPLES.map(example => example.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(exampleForLocation("?example=" + id, "#autoform").id).toBe(id);
      expect(exampleForLocation("", "#" + id).id).toBe(id);
    }
  });

  it("retains unrelated query parameters and document anchors", () => {
    expect(exampleLink("/playground", "?src=docs&example=useform", "#help", "fieldarray"))
      .toBe("/playground?src=docs&example=fieldarray#help");
    expect(exampleLink("/playground", "?src=docs", "#autoform", "agent-scaffold"))
      .toBe("/playground?src=docs&example=agent-scaffold");
    expect(exampleForLocation("?example=old", "#validation").id).toBe("validation");
  });
});
