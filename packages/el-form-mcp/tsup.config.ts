import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/scaffold.ts", "src/validate.ts"],
  splitting: false,
  dts: { entry: ["src/scaffold.ts", "src/validate.ts"] },
  format: ["esm"],
  target: "node18",
  clean: true,
  sourcemap: true,
});
