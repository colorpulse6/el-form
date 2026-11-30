import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/scaffold.ts"],
  splitting: false,
  dts: { entry: ["src/scaffold.ts"] },
  format: ["esm"],
  target: "node18",
  clean: true,
  sourcemap: true,
});
