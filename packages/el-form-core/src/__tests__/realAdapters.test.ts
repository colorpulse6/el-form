import { describe, expect, it } from "vitest";
import * as v from "valibot";
import * as yup from "yup";
import { SchemaAdapter } from "../validators";

describe("real Standard Schema adapters", () => {
  it("maps multiple nested Yup errors through its Standard Schema interface", async () => {
    const schema = yup.object({
      user: yup.object({
        email: yup.string().email("Email is invalid").required("Email is required"),
        profile: yup.object({
          age: yup.number().min(18, "Must be an adult").required("Age is required"),
        }),
      }),
    });

    await expect(
      SchemaAdapter.validateAsync(schema, {
        user: { email: "not-an-email", profile: { age: 12 } },
      })
    ).resolves.toEqual({
      isValid: false,
      errors: {
        "user.email": "Email is invalid",
        "user.profile.age": "Must be an adult",
      },
    });
  });

  it("does not treat an asynchronous Yup Standard Schema validation as valid synchronously", async () => {
    const schema = yup.object({
      username: yup.string().test(
        "available",
        "Username is taken",
        async () => false
      ),
    });

    expect(SchemaAdapter.validate(schema, { username: "ada" })).toEqual({
      isValid: false,
      errors: { form: "This schema requires SchemaAdapter.validateAsync()" },
    });
    await expect(
      SchemaAdapter.validateAsync(schema, { username: "ada" })
    ).resolves.toEqual({
      isValid: false,
      errors: { username: "Username is taken" },
    });
  });

  it("maps nested Valibot Standard Schema issues without using its internal fields", async () => {
    const schema = v.object({
      user: v.object({
        email: v.pipe(v.string(), v.email("Email is invalid")),
        profile: v.object({
          age: v.pipe(v.number(), v.minValue(18, "Must be an adult")),
        }),
      }),
    });

    await expect(
      SchemaAdapter.validateAsync(schema, {
        user: { email: "not-an-email", profile: { age: 12 } },
      })
    ).resolves.toEqual({
      isValid: false,
      errors: {
        "user.email": "Email is invalid",
        "user.profile.age": "Must be an adult",
      },
    });
  });
});
