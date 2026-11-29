// Unit tests: src/**/*.spec.ts (no database required).
/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: ".",
  roots: ["<rootDir>/src"],
  testRegex: ".*\\.spec\\.ts$",
  transform: {
    "^.+\\.(t|j)s$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.json" }],
  },
  // Generated Prisma client uses ESM-style "./x.js" specifiers for .ts files.
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/generated/**",
    "!src/main.ts",
    "!src/**/*.module.ts",
  ],
  coverageDirectory: "./coverage",
  // Decorator metadata, normally loaded by @nestjs/core.
  setupFiles: ["reflect-metadata", "<rootDir>/test/setup/jest-global.ts"],
  testEnvironment: "node",
};
