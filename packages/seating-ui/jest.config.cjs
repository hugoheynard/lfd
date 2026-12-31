/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  rootDir: "./",
  displayName: "seating-ui",
  // Seul le modèle PUR est testé ici. Les composants Angular le sont dans l'app
  // qui les embarque (`folie-event/__tests__/seating-ui/`), et le build AOT de
  // l'app vérifie leurs gabarits.
  testMatch: ["**/?(*.)+(spec|test).ts"],
  testPathIgnorePatterns: ["/node_modules/"],
  // `@lfd/contracts` s'expose en ESM, que ce runner CJS ne charge pas : on lit la source.
  moduleNameMapper: {
    "^@lfd/contracts/text-search$": "<rootDir>/../contracts/shared/src/text-search.ts",
  },
  transform: {
    "^.+\\.ts$": ["ts-jest", { tsconfig: "./tsconfig.test.json" }],
  },
};
