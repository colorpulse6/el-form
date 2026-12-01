import React from "react";

export const FormIdContext = React.createContext<string | undefined>(undefined);

let nextClientId = 0;

// React 16 and 17 cannot generate matching per-instance IDs during SSR.
// Keep the initial client render identical, then assign the mounted form an ID.
// A caller-supplied AutoForm id also works in the HTML before hydration.
function useLegacyFormId(): string | undefined {
  const [id, setId] = React.useState<string>();
  React.useEffect(() => {
    setId("el-form-" + ++nextClientId);
  }, []);
  return id;
}

export const useFormInstanceId = React.useId ?? useLegacyFormId;

/** Use a caller's DOM id, a named provider, or an id specific to this control. */
export function useFieldControlId(name: string, formId?: string, explicitId?: string): string {
  const generated = useFormInstanceId();
  const prefix = formId ?? generated;
  return explicitId ?? (prefix ? prefix + "-" + name : name);
}
