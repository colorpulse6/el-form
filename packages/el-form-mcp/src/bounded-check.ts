import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";
import type { AgentIssue } from "./diagnostics.js";
import type { SchemaCheckResult } from "./schema-check.js";

export const CHECK_TIMEOUT_MS = 5_000;

// Resolve through the package's own exports so the built worker is found from
// both the bundled server and the TypeScript sources used in tests.
const workerPath = createRequire(import.meta.url).resolve("el-form-mcp/dist/schema-worker.js");

export type BoundedCheck =
  | { completed: true; result: SchemaCheckResult }
  | { completed: false; issue: AgentIssue };

/**
 * Check a caller-supplied schema in a short-lived worker. A pattern with
 * catastrophic backtracking cannot be interrupted on its own thread, so
 * terminating the worker is what keeps the server responsive.
 */
export function checkSchemaBounded(
  schema: unknown,
  sample?: unknown,
  timeoutMs = CHECK_TIMEOUT_MS
): Promise<BoundedCheck> {
  return new Promise((resolve) => {
    let worker: Worker | undefined;
    const finish = (outcome: BoundedCheck) => {
      clearTimeout(timer);
      resolve(outcome);
      void worker?.terminate();
    };
    const fail = () => finish({
      completed: false,
      issue: {
        path: [], code: "check_failed", message: "The check stopped before it produced a result.",
        suggestion: "Reduce the size or nesting depth of the schema and sample, then check again.",
      },
    });

    const timer = setTimeout(() => finish({
      completed: false,
      issue: {
        path: [], code: "check_timeout", message: `The check did not finish within ${timeoutMs / 1000} seconds.`,
        suggestion: "Simplify any pattern with nested repetition, such as (a+)+, or use a smaller sample.",
      },
    }), timeoutMs);

    try {
      worker = new Worker(workerPath, {
        workerData: { schema, sample },
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      });
    } catch {
      // Copying extremely deep input to the worker can overflow the stack.
      fail();
      return;
    }
    worker.once("message", (result: SchemaCheckResult) => finish({ completed: true, result }));
    worker.once("error", fail);
    worker.once("exit", fail);
  });
}
