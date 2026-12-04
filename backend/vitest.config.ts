import { defineConfig } from "vitest/config";
import { testEnv } from "./test/env";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    globalSetup: ["./test/global-setup.ts"],
    setupFiles: ["./test/setup.ts"],
    env: testEnv,
    // One shared test database: run files one at a time (tests inside a file still isolate by user)
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
