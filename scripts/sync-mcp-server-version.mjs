#!/usr/bin/env node

/**
 * Copies the el-form-mcp package version into server.json, the metadata file
 * for the MCP Registry. Changesets only bumps package.json, so this runs right
 * after `changeset version`.
 */
import { readFileSync, writeFileSync } from "node:fs";

const packageDir = new URL("../packages/el-form-mcp/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, packageDir), "utf8"));

const { name, version } = read("package.json");
const server = read("server.json");
const entry = server.packages.find((item) => item.registryType === "npm" && item.identifier === name);
if (!entry) throw new Error(`server.json has no npm entry for ${name}`);

server.version = version;
entry.version = version;
writeFileSync(new URL("server.json", packageDir), `${JSON.stringify(server, null, 2)}\n`);
console.log(`server.json is at ${version}`);
