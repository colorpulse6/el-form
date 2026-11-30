import { useState } from "react";
import useIsBrowser from "@docusaurus/useIsBrowser";
import { AutoForm } from "el-form-react";
import type { AutoFormDesign, AutoFormTheme } from "el-form-react-components";
import { z } from "zod";

const themes: Array<{ value: AutoFormTheme; label: string; detail: string }> = [
  { value: "default", label: "Default", detail: "The shipped light baseline." },
  { value: "minimal", label: "Minimal", detail: "Lower chrome and no shadow." },
  { value: "dark", label: "Dark", detail: "A dark-surface form." },
  { value: "card", label: "Card", detail: "A raised, touch-friendly panel." },
  { value: "inline", label: "Inline", detail: "A responsive record-editing layout." },
  { value: "dense", label: "Dense", detail: "Tighter spacing for data entry." },
];

const showcaseSchema = z.object({
  name: z.string().trim().min(2, "Enter at least two characters"),
  email: z.string().email("Enter a valid email address"),
  role: z.enum(["admin", "user", "guest"]),
  subscribe: z.boolean().optional(),
});

const showcaseDesign: AutoFormDesign = {
  classNames: { container: "theme-showcase-form" },
};

export function ThemeShowcase() {
  const isInteractive = useIsBrowser();
  const [theme, setTheme] = useState<AutoFormTheme>("default");
  const [submitted, setSubmitted] = useState<string>("No successful submission yet.");
  const chosenTheme = themes.find((candidate) => candidate.value === theme)!;

  return (
    <fieldset
      disabled={!isInteractive}
      aria-labelledby="theme-showcase-title"
      data-testid="theme-showcase"
      style={{ display: "grid", gap: "1rem", margin: "1.5rem 0 0", padding: 0, border: 0, minWidth: 0 }}
    >
      <div>
        <h3 id="theme-showcase-title">Try an AutoForm style</h3>
        <p>Switch styles while editing. The same form instance keeps the values you enter.</p>
      </div>

      <label htmlFor="theme-showcase-selector">
        Form style
        <select
          id="theme-showcase-selector"
          aria-describedby="theme-showcase-description"
          value={theme}
          onChange={(event) => setTheme(event.target.value as AutoFormTheme)}
        >
          {themes.map((candidate) => (
            <option key={candidate.value} value={candidate.value}>
              {candidate.label}
            </option>
          ))}
        </select>
      </label>
      <p id="theme-showcase-description" aria-live="polite" style={{ margin: 0 }}>
        {chosenTheme.detail}
      </p>

      <div data-testid="theme-showcase-viewport" style={{ maxWidth: "48rem", minWidth: 0 }}>
        <AutoForm
          {...showcaseDesign}
          schema={showcaseSchema}
          theme={theme}
          initialValues={{ name: "", email: "", role: "user", subscribe: false }}
          noValidate
          onSubmit={(values) => setSubmitted(`${values.name} · ${values.email} · ${values.role}`)}
        />
      </div>

      <output aria-live="polite" data-testid="theme-showcase-submission">
        {submitted}
      </output>
    </fieldset>
  );
}
