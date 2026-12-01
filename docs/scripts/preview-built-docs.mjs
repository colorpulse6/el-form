import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { fileURLToPath } from "node:url";

const defaultBuild = process.env.EL_FORM_DOCS_BUILD ?? fileURLToPath(new URL("../build", import.meta.url));
const contentTypes = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

/** Serve a selected built-docs directory on an ephemeral loopback port during browser tests. */
export async function startDocsPreview({ buildDirectory = defaultBuild } = {}) {
  const build = resolve(buildDirectory);
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    const path = resolve(build, "." + pathname);
    if (path !== build && !path.startsWith(build + sep)) {
      response.writeHead(404).end();
      return;
    }
    for (const file of [path, path + ".html", resolve(path, "index.html")]) {
      try {
        const data = await readFile(file);
        response.writeHead(200, { "Content-Type": contentTypes[extname(file)] ?? "application/octet-stream" });
        response.end(data);
        return;
      } catch (error) {
        if (!["ENOENT", "ENOTDIR", "EISDIR"].includes(error.code)) {
          response.writeHead(500).end();
          return;
        }
      }
    }
    response.writeHead(404).end();
  });
  await new Promise((ready, fail) => {
    server.once("error", fail);
    server.listen(0, "127.0.0.1", ready);
  });
  return {
    origin: "http://127.0.0.1:" + server.address().port,
    close: () => new Promise((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    ),
  };
}
