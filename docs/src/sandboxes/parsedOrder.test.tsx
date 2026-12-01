// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OrderLinesPlayground } from "../components/OrderLinesPlayground";

afterEach(cleanup);

describe("order lines playground", () => {
  it("retains the editable spelling while submitting ordered rows and their parsed total", async () => {
    render(<OrderLinesPlayground />);
    fireEvent.click(screen.getByRole("button", { name: "Add line" }));
    const second = within(screen.getByRole("group", { name: "Line 2" }));
    const name = second.getByLabelText("Item");
    const quantity = second.getByLabelText<HTMLInputElement>("Quantity");
    fireEvent.change(name, { target: { value: "  Pens " } });
    fireEvent.change(quantity, { target: { value: "00" } });
    fireEvent.click(second.getByRole("button", { name: "Move up" }));
    const top = () => within(screen.getByRole("group", { name: "Line 1" }));
    expect(top().getByLabelText("Quantity")).toBe(quantity);
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
    const receipt = screen.getByRole("status");
    await waitFor(() => expect(JSON.parse(receipt.textContent!)).toEqual({
      lines: [{ item: "Pens", quantity: 0 }, { item: "Notebook", quantity: 2 }], totalUnits: 2,
    }));
    expect(quantity.value).toBe("00");
    fireEvent.click(top().getByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit order" }));
    await waitFor(() => expect(JSON.parse(receipt.textContent!).lines).toEqual([{ item: "Notebook", quantity: 2 }]));
  });

  it("links a nested parse error to its field, preserves the receipt and accepts the edit", async () => {
    render(<OrderLinesPlayground />);
    const input = screen.getByLabelText<HTMLInputElement>("Quantity");
    const save = screen.getByRole("button", { name: "Submit order" });
    fireEvent.change(input, { target: { value: "three" } });
    fireEvent.click(save);
    const error = await screen.findByRole("alert");
    expect(document.getElementById(input.getAttribute("aria-describedby")!)).toBe(error);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole("status").textContent).toBe("No submission yet.");
    fireEvent.change(input, { target: { value: "003" } });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    fireEvent.click(save);
    await waitFor(() => expect(JSON.parse(screen.getByRole("status").textContent!).totalUnits).toBe(3));
    expect(input.value).toBe("003");
  });
});
