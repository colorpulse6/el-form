import assert from "node:assert/strict";

/** Exercise the rendered order editor through its public controls. */
export async function checkOrderLines(page, cycle = 1) {
  const order = page.getByRole("form", { name: "Order editor" });
  const line = index => order.getByRole("group", { name: "Line " + index, exact: true });
  const waitForReceipt = async expectedLineCount => {
    const receipt = await page.waitForFunction(({ expectedTotal, expectedLineCount }) => {
      const source = document.querySelector("form output")?.textContent ?? "";
      try {
        const parsed = JSON.parse(source);
        return parsed.totalUnits === expectedTotal && parsed.lines?.length === expectedLineCount ? parsed : false;
      } catch {
        // React may be replacing the receipt text node. Do not treat an
        // incomplete JSON snapshot as a successful submit or a test failure.
        return false;
      }
    }, { expectedTotal: quantity, expectedLineCount });
    return receipt.jsonValue();
  };
  const quantity = 5 + (cycle % 90);
  const draftQuantity = String(quantity).padStart(3, "0");
  await line(1).getByLabel("Quantity").fill(draftQuantity);
  await order.getByRole("button", { name: "Add line" }).click();
  await line(2).getByLabel("Item").fill("  Pens  ");
  await line(2).getByLabel("Quantity").fill("bad");
  await line(2).getByRole("button", { name: "Move up" }).click();
  const save = order.getByRole("button", { name: "Submit order" });
  await save.click();
  const field = line(1).getByLabel("Quantity");
  const alert = line(1).getByRole("alert");
  await alert.filter({ hasText: "Enter one to three digits." }).waitFor();
  assert.equal(await field.getAttribute("aria-describedby"), await alert.getAttribute("id"));
  assert.equal(await field.evaluate(input => input === document.activeElement), true);
  assert.equal(await order.getByRole("status").innerText(), "No submission yet.");
  await field.fill("00");
  await save.click();
  const parsed = await waitForReceipt(2);
  assert.deepEqual(parsed, {
    lines: [{ item: "Pens", quantity: 0 }, { item: "Notebook", quantity }], totalUnits: quantity,
  });
  assert.equal(await field.inputValue(), "00");
  assert.equal(await line(2).getByLabel("Quantity").inputValue(), draftQuantity);
  await line(1).getByRole("button", { name: "Remove" }).click();
  await save.click();
  assert.deepEqual(await waitForReceipt(1), {
    lines: [{ item: "Notebook", quantity }], totalUnits: quantity,
  });
}
