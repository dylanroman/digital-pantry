// End-to-end tests: test/**/*.e2e-spec.ts against a real PostgreSQL test database.
/** @type {import('jest').Config} */
module.exports = {
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: "..",
  roots: ["<rootDir>/test"],
  testRegex: ".*\\.e2e-spec\\.ts$",
  transform: {
    "^.+\\.(t|j)s$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.json" }],
  },
  moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" },
  testEnvironment: "node",
  globalSetup: "<rootDir>/test/setup/global-setup.ts",
  setupFiles: [
    "<rootDir>/test/setup/jest-global.ts",
    "<rootDir>/test/setup/env.ts",
  ],
  testTimeout: 30000,
};
