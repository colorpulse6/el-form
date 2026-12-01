import { lazy, Suspense } from "react";
import Link from "@docusaurus/Link";
import useIsBrowser from "@docusaurus/useIsBrowser";
import { useLocation } from "@docusaurus/router";
import { PLAYGROUND_EXAMPLES, exampleForLocation, exampleLink } from "../sandboxes/registry";
import { TransformPlayground } from "./TransformPlayground";
import { OrderLinesPlayground } from "./OrderLinesPlayground";
import { AgentPlayground } from "./AgentPlayground";
import styles from "./Playground.module.css";

const Sandbox = lazy(() => import("./Sandbox").then(module => ({ default: module.Sandbox })));

export function Playground() {
  const { pathname, search, hash } = useLocation();
  const isBrowser = useIsBrowser();
  // The static page and the first hydration render start from the same example.
  const example = exampleForLocation(isBrowser ? search : "", isBrowser ? hash : "");

  return (
    <div className={styles.layout}>
      <nav className={styles.nav} aria-label="Playground examples">
        <ul className={styles.links}>
          {PLAYGROUND_EXAMPLES.map(item => (
            <li key={item.id}>
              <Link
                className={styles.link}
                to={exampleLink(pathname, isBrowser ? search : "", isBrowser ? hash : "", item.id)}
                aria-current={item.id === example.id ? "page" : undefined}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <section key={example.id} className={styles.panel} aria-labelledby="example-heading">
        <h2 id="example-heading">{example.label}</h2>
        {example.kind === "sandpack" && <p>{example.description}</p>}
        {example.kind === "sandpack" ? (
          <Suspense fallback={<p role="status">Loading code editor…</p>}>
            <Sandbox files={example.files} previewHeight={520} />
          </Suspense>
        ) : example.view === "transform" ? (
          <TransformPlayground />
        ) : example.view === "order-lines" ? (
          <OrderLinesPlayground />
        ) : (
          <AgentPlayground />
        )}
      </section>
    </div>
  );
}
