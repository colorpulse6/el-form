import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormCase, FormSwitch } from "../Form";
import { FormProvider, useForm } from "el-form-react-hooks";
import { z } from "zod";

const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("a") }),
  z.object({ kind: z.literal("b") }),
]);

function Demo({ legacy }: { legacy: boolean }) {
  const form = useForm<{ kind: "a" | "b" }>({ defaultValues: { kind: "a" } });
  const cases = <FormCase value="a">{() => <span>case a</span>}</FormCase>;
  return (
    <FormProvider form={form}>
      {legacy ? <FormSwitch on="a" form={form}>{cases}</FormSwitch> : <FormSwitch field="kind">{cases}</FormSwitch>}
    </FormProvider>
  );
}

describe("switching FormSwitch configurations", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("changes documented FormSwitch API modes across renders", () => {
    const { rerender } = render(<Demo legacy={false} />);
    expect(screen.getByText("case a")).toBeTruthy();
    expect(() => rerender(<Demo legacy />)).not.toThrow();
  });

  it("changes the documented schema and field APIs across renders", () => {
    function SchemaDemo({ schemaMode }: { schemaMode: boolean }) {
      const form = useForm<{ kind: "a" | "b" }>({ defaultValues: { kind: "a" } });
      const cases = <FormCase value="a">{() => <span>schema case a</span>}</FormCase>;
      return <FormProvider form={form}>{schemaMode ? <FormSwitch schema={schema}>{cases}</FormSwitch> : <FormSwitch field="kind">{cases}</FormSwitch>}</FormProvider>;
    }
    const reactError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { rerender } = render(<SchemaDemo schemaMode />);
    expect(screen.getByText("schema case a")).toBeTruthy();
    expect(() => rerender(<SchemaDemo schemaMode={false} />)).not.toThrow();
    expect(reactError).not.toHaveBeenCalled();
  });

  it("changes an invalid schema to a discriminated union without changing hooks", () => {
    const invalidSchema = z.object({ kind: z.literal("a") });
    function SchemaValidityDemo({ valid }: { valid: boolean }) {
      const form = useForm<{ kind: "a" | "b" }>({ defaultValues: { kind: "a" } });
      const cases = [
        <FormCase key="case" value="a">{() => <span>valid schema case</span>}</FormCase>,
        <span key="fallback">invalid schema fallback</span>,
      ];
      return <FormProvider form={form}><FormSwitch schema={valid ? schema : invalidSchema}>{cases}</FormSwitch></FormProvider>;
    }

    const reactError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { rerender } = render(<SchemaValidityDemo valid={false} />);
    expect(screen.getByText("invalid schema fallback")).toBeTruthy();
    rerender(<SchemaValidityDemo valid />);
    expect(screen.getByText("valid schema case")).toBeTruthy();
    expect(reactError).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith("FormSwitch: Provided schema is not a discriminated union");
  });

  it("changes legacy context from a null value to a matching value without changing hooks", () => {
    function LegacyContextDemo({ on }: { on: "a" | null }) {
      const form = useForm<{ kind: "a" | "b" }>({ defaultValues: { kind: "a" } });
      return <FormProvider form={form}><FormSwitch on={on}><FormCase value="a">{() => <span>legacy context case</span>}</FormCase></FormSwitch></FormProvider>;
    }

    const reactError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { rerender } = render(<LegacyContextDemo on={null} />);
    expect(screen.queryByText("legacy context case")).toBeNull();
    rerender(<LegacyContextDemo on="a" />);
    expect(screen.getByText("legacy context case")).toBeTruthy();
    expect(reactError).not.toHaveBeenCalled();
  });

  it("keeps legacy null and undefined values outside a provider as empty branches", () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const cases = <FormCase value="a">{() => <span>should not render</span>}</FormCase>;
    const { container, rerender } = render(<FormSwitch on={null}>{cases}</FormSwitch>);
    expect(container.textContent).toBe("");
    expect(warning).toHaveBeenCalledWith("FormSwitch: 'form' and 'on' props are deprecated; use the 'field' prop for type-safe narrowing.");
    rerender(<FormSwitch on={undefined}>{cases}</FormSwitch>);
    expect(container.textContent).toBe("");
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it("keeps the legacy explicit form independent of FormProvider context", () => {
    function LegacyExplicitDemo() {
      const form = useForm<{ kind: "a" }>({ defaultValues: { kind: "a" } });
      return <FormSwitch on="a" form={form}><FormCase value="a">{received => <span>{received.watch("kind") === "a" ? "explicit legacy case" : "wrong form"}</span>}</FormCase></FormSwitch>;
    }

    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(<LegacyExplicitDemo />);
    expect(screen.getByText("explicit legacy case")).toBeTruthy();
  });

  it("uses newly supplied union options when children and the active field stay the same", () => {
    const children = <FormCase value="a">{() => <span>Hand-written case</span>}</FormCase>;
    const options = { a: [{ name: "note", label: "Generated note" }] };
    function ChangingMode({ generated }: { generated: boolean }) {
      const form = useForm({ defaultValues: { kind: "a", note: "" } });
      return (
        <FormProvider form={form}>
          <FormSwitch field="kind" {...(generated ? { unionOptions: options } : {})}>
            {children}
          </FormSwitch>
        </FormProvider>
      );
    }
    const { rerender } = render(<ChangingMode generated={false} />);
    expect(screen.getByText("Hand-written case")).toBeTruthy();
    rerender(<ChangingMode generated />);
    expect(screen.getByRole("textbox", { name: "Generated note" })).toBeTruthy();
    rerender(<ChangingMode generated={false} />);
    expect(screen.getByText("Hand-written case")).toBeTruthy();
  });

  it("updates a generated field when the active case keeps its discriminator", () => {
    function OptionsDemo({ label }: { label: string }) {
      const form = useForm<{ kind: "a"; note: string }>({ defaultValues: { kind: "a", note: "" } });
      return (
        <FormProvider form={form}>
          <FormSwitch field="kind" unionOptions={{ a: [{ name: "note", label, type: "text" }] }} />
        </FormProvider>
      );
    }

    const { rerender } = render(<OptionsDemo label="Original note" />);
    expect(screen.getByRole("textbox", { name: "Original note" })).toBeTruthy();
    rerender(<OptionsDemo label="Renamed note" />);
    expect(screen.getByRole("textbox", { name: "Renamed note" })).toBeTruthy();
  });
});
