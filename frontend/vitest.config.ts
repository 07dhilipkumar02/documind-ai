import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // React 19 automatic JSX runtime (no plugin needed)
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
