import { describe, expect, it } from "vitest";
import { z } from "zod";
import { z as z3 } from "zod/v3";
import { getArrayElementType, getTypeName } from "../zodHelpers";

describe.each([["installed Zod", z], ["Zod 3", z3]] as const)("array introspection with %s", (_name, zod: any) => {
  it("names arrays and their elements", () => {
    const rows = zod.array(zod.object({ sku: zod.string() }));
    expect(getTypeName(rows)).toBe("ZodArray");
    expect(getTypeName(getArrayElementType(rows))).toBe("ZodObject");
    expect(getTypeName(getArrayElementType(zod.array(zod.number())))).toBe("ZodNumber");
    expect(getTypeName(rows.optional())).toBe("ZodOptional");
  });
});
