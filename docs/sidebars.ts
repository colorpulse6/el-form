const sidebars = {
  docs: [
    {
      type: "category",
      label: "Getting Started",
      items: [
        "intro",
        "installation",
        "quick-start",
        "examples",
        "comparison",
        {
          type: "link",
          label: "Playground ↗",
          href: "/playground",
        },
      ],
    },
    {
      type: "category",
      label: "Concepts",
      items: [
        "concepts/philosophy",
        "concepts/validation",
        "concepts/form-state",
        "concepts/performance",
        "concepts/accessibility",
        "concepts/component-reusability",
      ],
    },
    {
      type: "category",
      label: "Guides",
      items: [
        "guides/ai-agents",
        "guides/testing-generated-forms",
        "guides/use-form",
        "guides/react-query",
        "guides/auto-form",
        "guides/conditional-rendering",
        "guides/error-handling",
        "guides/async-validation",
        "guides/array-fields",
        "guides/custom-components",
        "guides/integration-with-ui-libraries",
        "guides/styling-and-themes",
        "guides/migration",
      ],
    },
    {
      type: "category",
      label: "API Reference",
      items: [
        "api/overview",
        "api/use-form",
        "api/auto-form",
        "api/form-provider",
        "api/field-components",
        "field-types",
      ],
    },
    {
      type: "category",
      label: "Tools",
      items: ["tools/mcp-server"],
    },
    "faq",
    "changelog",
  ],
};

export default sidebars;
