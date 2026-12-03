import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["apps/**/test/**/*.test.ts", "packages/**/test/**/*.test.ts", "tests/**/*.test.ts"],
    // Los tests con PostgreSQL/Redis comparten base de datos: no pueden ejecutarse en paralelo.
    fileParallelism: false
  }
});
