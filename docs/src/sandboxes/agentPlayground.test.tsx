// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentPlayground } from "../components/AgentPlayground";

afterEach(cleanup);

describe("AgentPlayground", () => {
  it("uses the MCP field contract to generate matching component text and schema", () => {
    render(React.createElement(AgentPlayground));

    expect(screen.getByRole("status").textContent).toContain("3 fields pass");
    expect(screen.getByLabelText("Generated TypeScript component").textContent).toContain("AutoForm");
    expect(screen.getByLabelText("Generated TypeScript component").textContent).toContain("workEmail");

    fireEvent.click(screen.getByText("Input JSON Schema"));
    expect(screen.getByLabelText("Generated input JSON Schema").textContent).toContain('"workEmail"');
    expect(screen.getByLabelText("Generated input JSON Schema").textContent).toContain('"member"');
  });

  it("reports structured field issues without trying to scaffold invalid input", () => {
    render(React.createElement(AgentPlayground));
    fireEvent.change(screen.getByLabelText("Field description"), {
      target: { value: '[{ "name": "role", "type": "select", "options": [] }]' },
    });

    const issue = screen.getByRole("alert");
    expect(issue.textContent).toContain("fields.0.options");
    expect(issue.textContent).toContain("select needs between 1 and 100 choices");
    expect(screen.queryByLabelText("Generated TypeScript component")).toBeNull();
  });

  it("changes generated API while disabling themes for the custom form API", () => {
    render(React.createElement(AgentPlayground));
    fireEvent.change(screen.getByLabelText("API"), { target: { value: "useform" } });

    expect((screen.getByLabelText("Theme") as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByLabelText("Generated TypeScript component").textContent).toContain('import { useForm }');
    expect(screen.getByLabelText("Generated TypeScript component").textContent).not.toContain('theme="dark"');
  });

  it("generates a matching submission test on demand and copies that file independently", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(React.createElement(AgentPlayground));
    expect(screen.queryByLabelText("Generated submission test")).toBeNull();
    fireEvent.click(screen.getByText("Submission test"));
    const source = await screen.findByLabelText("Generated submission test");
    expect(source.textContent).toContain('from "./GeneratedForm"');
    expect(source.textContent).toContain("workEmail");
    fireEvent.click(screen.getByRole("button", { name: "Copy test" }));
    await screen.findByRole("button", { name: "Test copied" });
    expect(writeText).toHaveBeenCalledWith(source.textContent);
    expect(screen.getByRole("button", { name: "Copy TSX" })).toBeTruthy();
  });

  it("handles a clipboard failure and resets the chosen generator settings", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error("no permission")) },
    });
    render(React.createElement(AgentPlayground));

    fireEvent.click(screen.getByRole("button", { name: "Copy TSX" }));
    await waitFor(() => expect(screen.getByText(/Copy is unavailable/)).toBeTruthy());

    fireEvent.change(screen.getByLabelText("API"), { target: { value: "useform" } });
    fireEvent.change(screen.getByLabelText("Field description"), { target: { value: "not json" } });
    fireEvent.click(screen.getByRole("button", { name: "Reset example" }));

    expect((screen.getByLabelText("API") as HTMLSelectElement).value).toBe("autoform");
    expect((screen.getByLabelText("Field description") as HTMLTextAreaElement).value).toContain("workEmail");
  });
});
