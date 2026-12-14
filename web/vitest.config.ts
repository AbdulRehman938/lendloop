import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "edge-runtime", // closest match to the Convex runtime
    include: ["{convex,src}/**/*.test.ts"],
  },
});
