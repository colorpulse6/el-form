import { describe, it, expect, expectTypeOf, beforeEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { z } from "zod";
import { AutoForm, type AutoFormDesign, type AutoFormTheme } from "..";
beforeEach(cleanup);
const schema = z.object({ name: z.string() });

it("sets data-el-form-theme when theme is given", () => {
  const { container } = render(
    <AutoForm schema={schema} theme="dark" onSubmit={() => {}} />
  );
  expect(
    container
      .querySelector(".el-form-container")
      ?.getAttribute("data-el-form-theme")
  ).toBe("dark");
});
it("sets no theme attribute by default", () => {
  const { container } = render(
    <AutoForm schema={schema} onSubmit={() => {}} />
  );
  expect(
    container
      .querySelector(".el-form-container")
      ?.hasAttribute("data-el-form-theme")
  ).toBe(false);
});

describe("official design presets", () => {
  for (const theme of ["card", "inline", "dense"] as const) {
    it(`sets the ${theme} theme attribute`, () => {
      const { container } = render(
        <AutoForm schema={schema} theme={theme} onSubmit={() => {}} />
      );
      expect(
        container.querySelector(".el-form-container")?.getAttribute("data-el-form-theme")
      ).toBe(theme);
    });
  }

  it("exports a spreadable design type using the official presets", () => {
    const design = {
      theme: "inline",
      classNames: { actions: "record-actions" },
    } satisfies AutoFormDesign;
    expectTypeOf(design.theme).toEqualTypeOf<"inline">();
    expectTypeOf<AutoFormTheme>().toMatchTypeOf<AutoFormDesign["theme"]>();
  });
});
