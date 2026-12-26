import { defineConfig } from "vitest/config";

export default defineConfig({
  // Lets tests import "@/lib/..." the same way the app does.
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
