// Runs one schema check away from the thread that serves the MCP connection.
import { parentPort, workerData } from "node:worker_threads";
import { checkSchema } from "./schema-check.js";

const { schema, sample } = workerData as { schema: unknown; sample?: unknown };
parentPort!.postMessage(checkSchema(schema, sample));
