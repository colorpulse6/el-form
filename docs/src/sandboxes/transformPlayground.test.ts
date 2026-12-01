// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  createQuantitySchema,
  DEFAULT_TRANSFORM_SETTINGS,
  transformPlaygroundSource,
  TransformPlayground,
} from "../components/TransformPlayground";

afterEach(cleanup);

describe("TransformPlayground", () => {
  it("keeps editable text separate from a valid parsed number", async () => {
    render(React.createElement(TransformPlayground));
    const quantity = screen.getByLabelText("Quantity to transform");

    fireEvent.change(quantity, { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit parsed number" }));
    const error = await screen.findByRole("alert");
    expect(error.textContent).toContain("Enter 3 or more");
    expect(screen.getByLabelText("Editable input JSON").textContent).toContain('"2"');
    expect(screen.getByLabelText("Parsed output JSON").textContent).toContain("Waiting");

    fireEvent.change(quantity, { target: { value: " 12 " } });
    fireEvent.click(screen.getByRole("button", { name: "Submit parsed number" }));
    await waitFor(() => expect(screen.getByLabelText("Parsed output JSON").textContent).toContain("12"));
    expect(screen.getByLabelText("Editable input JSON").textContent).toContain('" 12 "');
    expect(createQuantitySchema(DEFAULT_TRANSFORM_SETTINGS).safeParse({ quantity: "9".repeat(400) }).success).toBe(false);
  });

  it("updates the real schema, source and reset state from settings", async () => {
    render(React.createElement(TransformPlayground));
    const quantity = screen.getByLabelText("Quantity to transform") as HTMLInputElement;
    fireEvent.change(quantity, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit parsed number" }));
    await waitFor(() => expect(screen.getByLabelText("Parsed output JSON").textContent).toContain("5"));

    fireEvent.change(screen.getByLabelText("Minimum accepted number"), { target: { value: "8" } });
    expect(screen.getByLabelText("Transform source code").textContent).toContain("value >= 8");
    expect(quantity.value).toBe("5");
    expect(screen.getByLabelText("Parsed output JSON").textContent).toContain("Waiting");

    fireEvent.click(screen.getByRole("button", { name: "Submit parsed number" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Enter 8 or more");

    fireEvent.click(screen.getByLabelText("Trim whitespace before parsing"));
    expect(screen.getByLabelText("Transform source code").textContent).toContain("transform(value => value)");
    fireEvent.change(screen.getByLabelText("Quantity to transform"), { target: { value: " 8 " } });
    fireEvent.click(screen.getByRole("button", { name: "Submit parsed number" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Enter a whole number");

    fireEvent.change(screen.getByLabelText("Quantity to transform"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit parsed number" }));
    await waitFor(() => expect(screen.getByLabelText("Parsed output JSON").textContent).toContain("8"));

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect((screen.getByLabelText("Quantity to transform") as HTMLInputElement).value).toBe(""));
    expect(screen.getByLabelText("Parsed output JSON").textContent).toContain("Waiting");
  });

  it("uses the selected trimming rule in the actual Zod schema", () => {
    expect(createQuantitySchema(DEFAULT_TRANSFORM_SETTINGS).parse({ quantity: " 3 " })).toEqual({ quantity: 3 });
    expect(createQuantitySchema({ minimum: 3, trimWhitespace: false }).safeParse({ quantity: " 3 " }).success).toBe(false);
    expect(transformPlaygroundSource({ minimum: 8, trimWhitespace: false })).toContain("value => value");
    expect(transformPlaygroundSource(DEFAULT_TRANSFORM_SETTINGS)).toContain("Number.isSafeInteger");
  });
});
