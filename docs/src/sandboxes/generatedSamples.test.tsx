// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { AgentPlayground } from "../components/AgentPlayground";

afterEach(cleanup);

async function openSample() {
  render(React.createElement(AgentPlayground));
  expect(screen.queryByLabelText("Sample JSON")).toBeNull();
  fireEvent.click(screen.getByText("Check sample data"));
  return await screen.findByLabelText<HTMLTextAreaElement>("Sample JSON");
}

describe("portable sample checker in the generator", () => {
  it("accepts a valid sample, explains an invalid field and verifies a repair", async () => {
    const editor = await openSample();
    const check = screen.getByRole("button", { name: "Check sample" });
    fireEvent.click(check);
    await screen.findByText("Sample passes the input JSON Schema.");
    fireEvent.click(screen.getByRole("button", { name: "Use invalid example" }));
    expect(screen.queryByText("Sample passes the input JSON Schema.")).toBeNull();
    fireEvent.click(check);
    const alert = await screen.findByRole("alert");
    expect(editor.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(editor.getAttribute("aria-describedby") ?? "")).toBe(alert);
    expect(alert.textContent).toContain("workEmail");
    expect(alert.textContent).toContain("format");
    const bad = JSON.parse(editor.value);
    fireEvent.change(editor, { target: { value: JSON.stringify({ ...bad, workEmail: "repaired@example.test" }) } });
    fireEvent.click(check);
    await screen.findByText("Sample passes the input JSON Schema.");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(editor.hasAttribute("aria-invalid")).toBe(false);
    expect(editor.hasAttribute("aria-describedby")).toBe(false);
    expect(screen.queryByLabelText("Generated submission test")).toBeNull();
  });

  it("reports JSON syntax errors and resets custom sample text", async () => {
    const editor = await openSample();
    const defaultText = editor.value;
    fireEvent.change(editor, { target: { value: "{" } });
    fireEvent.click(screen.getByRole("button", { name: "Check sample" }));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Enter valid JSON");
    expect(document.getElementById(editor.getAttribute("aria-describedby") ?? "")).toBe(alert);
    fireEvent.click(screen.getByRole("button", { name: "Reset example" }));
    expect((screen.getByLabelText("Sample JSON") as HTMLTextAreaElement).value).toBe(defaultText);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("rechecks edited data when the field contract changes and preserves it when the theme changes", async () => {
    const editor = await openSample();
    fireEvent.change(editor, { target: { value: "null" } });
    fireEvent.click(screen.getByRole("button", { name: "Check sample" }));
    await screen.findByText("Sample failed validation");
    fireEvent.change(screen.getByLabelText("Theme"), { target: { value: "card" } });
    expect(screen.getByText("Sample failed validation")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Field description"), { target: { value: '[{"name":"nickname","optional":true}]' } });
    expect(editor.value).toBe("null");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Use invalid example" })).toBeNull();
    fireEvent.change(editor, { target: { value: "{}" } });
    fireEvent.click(screen.getByRole("button", { name: "Check sample" }));
    await screen.findByText("Sample passes the input JSON Schema.");
  });
});
