import Layout from "@theme/Layout";
import Link from "@docusaurus/Link";
import { Playground } from "../components/Playground";

export default function PlaygroundPage(): JSX.Element {
  return (
    <Layout
      title="Playground"
      description="Interactive El Form playground: test Zod schema transforms, generate typed React forms, preview themes, and edit live working form examples."
    >
      <main className="container margin-vert--lg">
        <Link to="/docs/intro">← Back to docs</Link>
        <h1 className="margin-top--md">Playground</h1>
        <p>Try schema transforms and the form generator in your browser. The five code examples open an editable Sandpack preview.</p>
        <Playground />
      </main>
    </Layout>
  );
}
