import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Sign-in tests check real scrypt hashes, which are slow on purpose.
    testTimeout: 15_000,
  },
});
