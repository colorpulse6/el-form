import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createValidatorFromSchema, validateForm } from "../compatibility";

describe("schema migration helpers", () => {
  const transformedQuantity = z.object({
    quantity: z.string().transform(Number),
  });

  it("uses onSubmit when no events are supplied", () => {
    expect(createValidatorFromSchema(transformedQuantity)).toEqual({
      onSubmit: transformedQuantity,
    });
  });

  it("keeps the default onSubmit event when undefined is forwarded", () => {
    expect(createValidatorFromSchema(transformedQuantity, undefined)).toEqual({
      onSubmit: transformedQuantity,
    });
  });

  it("uses each selected literal event without adding another", () => {
    expect(
      createValidatorFromSchema(transformedQuantity, ["onChange", "onBlur"] as const)
    ).toEqual({ onChange: transformedQuantity, onBlur: transformedQuantity });
  });

  it("does not invent validators for a runtime-selected event list", () => {
    const events: Array<"onChange" | "onSubmit"> = [];
    expect(createValidatorFromSchema(transformedQuantity, events)).toEqual({});
  });

  it("keeps the legacy validator result in the caller's input representation", () => {
    const input = { quantity: "03" };
    expect(validateForm(transformedQuantity, input)).toEqual({
      success: true,
      data: input,
    });
  });
});
