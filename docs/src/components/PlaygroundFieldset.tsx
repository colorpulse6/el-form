import { useEffect, useState, type ComponentPropsWithoutRef } from "react";

/** Prevent a first edit from being replaced when React takes over the static page. */
export function PlaygroundFieldset(props: ComponentPropsWithoutRef<"fieldset">) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return <fieldset {...props} disabled={!ready} />;
}
