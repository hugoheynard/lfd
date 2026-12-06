import assert from "node:assert/strict";
import { test } from "node:test";

import { rootFileRelaunchesAll } from "../ci/root-scope.mjs";

/**
 * Régression : une ligne de CLAUDE.md ou d'une porte relançait toute la CI,
 * e2e comprises, alors qu'aucun job de périmètre ne lit ces fichiers.
 */
test("la consigne, les portes et les outils locaux ne relancent pas tout", () => {
  for (const file of [
    "CLAUDE.md",
    "documentation/README.md",
    ".claude/agents/vitruve.md",
    ".githooks/pre-push",
    ".run/lfd-api.run.xml",
    "lint/lint-backend.json",
    "lint/lib/x.mjs",
    "dev-toolbox/gates/pricing-snapshot-scope.mjs",
    "dev-toolbox/__tests__/root-scope.test.mjs",
    ".github/workflows/deploy_lfd_api.yml",
    "dev-toolbox/ci/ci-failures.mjs",
    "pnpm-lock.yaml",
  ]) {
    assert.equal(rootFileRelaunchesAll(file), false, file);
  }
});

test("ce que les jobs exécutent ou compilent relance tout", () => {
  for (const file of [
    "dev-toolbox/ci/affected.mjs",
    "dev-toolbox/ci/e2e-shard.mjs",
    "dev-toolbox/ci/migration-drift.mjs",
    ".github/workflows/ci.yml",
    ".github/actions/paquets-construits/action.yml",
    "pnpm-workspace.yaml",
    "tsconfig.base.json",
    "tsconfig/tsflags.backend.json",
    "turbo.json",
    "package.json",
    ".prettierrc",
    "docker-compose.dev.yml",
  ]) {
    assert.equal(rootFileRelaunchesAll(file), true, file);
  }
});

test("un fichier de racine inconnu relance tout : l'inerte se nomme, le reste est présumé dangereux", () => {
  assert.equal(rootFileRelaunchesAll("nouveau-dossier/config.json"), true);
  assert.equal(rootFileRelaunchesAll("dev-toolbox-ci/x.mjs"), true);
});

test("un fichier de paquet n'est pas de la racine : turbo en décide", () => {
  assert.equal(rootFileRelaunchesAll("apps/lfd-api/src/main.ts"), false);
  assert.equal(rootFileRelaunchesAll("packages/contracts/shared/src/index.ts"), false);
  assert.equal(rootFileRelaunchesAll("gateway/src/index.ts"), false);
});
