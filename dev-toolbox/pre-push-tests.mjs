#!/usr/bin/env node
/**
 * **Les tests que le push concerne, et eux seuls** — lancé par
 * `.githooks/pre-push` après les portes et les typechecks, sur un push vers
 * `dev`. Il lit sur l'entrée standard les chemins changés (un par ligne).
 *
 * Pourquoi : sur les trente derniers échecs de CI (relevé du 2026-12-05), une
 * partie venait de tests qu'aucune porte ne peut remplacer — un budget de
 * lectures, une spec voisine cassée par un contrat changé. Les lancer tous au
 * push coûterait des dizaines de minutes ; les lancer là où le diff touche
 * coûte quelques dizaines de secondes.
 *
 * Ce qu'il lance :
 * - **backend** : `jest --findRelatedTests` sur les sources changées de
 *   `apps/lfd-api` — jest suit le graphe d'imports, donc une spec qui importe
 *   le fichier touché, même de loin, tourne (≈ 15 s) ;
 * - **fronts** : `ng test --include <dossier>/**` pour chaque dossier touché
 *   — les specs y sont rangées par composant (≈ 50 s, compilation comprise).
 *   Un dossier sans spec prend celui du dessus, jusqu'à deux crans : le
 *   constructeur refuse un `--include` qui ne trouve rien ;
 * - **budget de lectures du devis** : l'e2e `pricing-budget` quand le
 *   chiffrage ou le catalogue bouge, si le Postgres de dev tourne et
 *   qu'aucune autre chaîne e2e n'y est déjà (deux chaînes l'ont fait tomber) ;
 * - **déclencheurs des journaux** : l'e2e `versions` quand une migration bouge,
 *   aux mêmes conditions. Une table qui gagne un déclencheur `record_*_change`
 *   s'inscrit dans sa liste, et rien d'autre ne le dit avant la CI.
 *
 * Ce qu'il ne fait pas : le build AOT, les e2e complètes, les tests de
 * `packages/` (un contrat changé y passe par les typechecks du hook). La CI
 * reste juge. `LFD_PREPUSH_SKIP_TESTS=1` l'écarte pour un push.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const API = "apps/lfd-api/";
const FRONTS = [
  "apps/lfd-backoffice-frontend/",
  "apps/lfc-ecommerce-frontend/",
  "apps/folie-event-public-frontend/",
  "apps/folie-event-door/",
];
const SOURCE = /\.(ts|mts|html)$/u;
const BUDGET_TRIGGERS = [
  /^apps\/lfd-api\/src\/lafoliecoffee\/pricing\//u,
  /^apps\/lfd-api\/src\/lafoliecoffee\/catalog\//u,
];
const MIGRATION = /^apps\/lfd-api\/prisma\/migrations\/.+\.sql$/u;
const JEST_ENV = {
  NODE_OPTIONS: "--experimental-vm-modules --max-old-space-size=6144",
  NODE_ENV: "test",
};

/** Combien de crans on remonte pour trouver des specs au-dessus d'un fichier. */
const MAX_CLIMB = 2;

/** Vrai si un dossier (absolu) porte une spec, à n'importe quelle profondeur. */
export function hasSpecsOnDisk(dir) {
  try {
    return readdirSync(dir, { recursive: true }).some((name) => String(name).endsWith(".spec.ts"));
  } catch {
    return false;
  }
}

/** Le dossier de specs le plus proche d'un dossier touché, ou `null`. */
function specDir(front, dir, hasSpecs) {
  let current = dir;
  for (let climb = 0; climb <= MAX_CLIMB; climb += 1) {
    if (hasSpecs(join(ROOT, front, current))) return current;
    if (current === "src" || current === ".") return null;
    current = dirname(current);
  }
  return null;
}

/** Une e2e, une seule, sur la base jetable. */
function databaseStep(label, spec) {
  return {
    label,
    cwd: API,
    program: "pnpm",
    args: ["exec", "jest", "-c", "jest.e2e.cjs", "--runInBand", "--forceExit", spec],
    env: { ...JEST_ENV, NODE_OPTIONS: "--experimental-vm-modules --max-old-space-size=2048" },
    needsDatabase: true,
  };
}

/**
 * Le plan, pur : `[{ label, cwd, program, args, env?, needsDatabase? }]`
 * pour une liste de chemins changés (relatifs à la racine).
 */
export function planTests(changed, hasSpecs = hasSpecsOnDisk) {
  const files = [...new Set(changed.map((path) => path.trim()).filter(Boolean))];
  const plan = [];

  const apiSources = files.filter(
    (path) => path.startsWith(`${API}src/`) && SOURCE.test(path) && !path.endsWith(".e2e-spec.ts"),
  );
  if (apiSources.length > 0) {
    plan.push({
      label: `backend — specs liées à ${apiSources.length} fichier(s)`,
      cwd: API,
      program: "pnpm",
      args: [
        "exec",
        "jest",
        "-c",
        "jest.unit.cjs",
        "--passWithNoTests",
        "--findRelatedTests",
        ...apiSources.map((path) => `${ROOT}${path}`),
      ],
      env: JEST_ENV,
    });
  }

  for (const front of FRONTS) {
    const dirs = [
      ...new Set(
        files
          .filter((path) => path.startsWith(`${front}src/`) && SOURCE.test(path))
          .map((path) => specDir(front, dirname(path.slice(front.length)), hasSpecs))
          .filter((dir) => dir !== null),
      ),
    ].sort();
    if (dirs.length === 0) continue;
    plan.push({
      label: `${front.slice(5, -1)} — specs de ${dirs.length} dossier(s)`,
      cwd: front,
      program: "pnpm",
      args: ["exec", "ng", "test", ...dirs.flatMap((dir) => ["--include", `${dir}/**/*.spec.ts`])],
    });
  }

  if (files.some((path) => BUDGET_TRIGGERS.some((trigger) => trigger.test(path)))) {
    plan.push(
      databaseStep(
        "budget de lectures du devis (e2e pricing-budget)",
        "test/pricing-budget.e2e-spec.ts",
      ),
    );
  }
  if (files.some((path) => MIGRATION.test(path))) {
    plan.push(
      databaseStep("déclencheurs des journaux (e2e versions)", "test/versions.e2e-spec.ts"),
    );
  }
  return plan;
}

/** Pourquoi une étape qui demande la base ne peut pas tourner ici, ou `null`. */
function databaseUnavailable() {
  try {
    const names = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" });
    if (!names.split("\n").includes("lfd-dev-postgres"))
      return "le Postgres de dev ne tourne pas (pnpm dev:infra)";
  } catch {
    return "docker ne répond pas";
  }
  const running = spawnSync("pgrep", ["-f", "jest.e2e.cjs"], { encoding: "utf8" });
  if (running.stdout.trim() !== "") return "une autre chaîne e2e tourne déjà sur la base";
  return null;
}

function main() {
  if (process.env["LFD_PREPUSH_SKIP_TESTS"] === "1") {
    console.log("→ tests ciblés : écartés (LFD_PREPUSH_SKIP_TESTS=1).");
    return;
  }
  const plan = planTests(readFileSync(0, "utf8").split("\n"));
  if (plan.length === 0) {
    console.log("→ tests ciblés : aucun fichier testable dans le push.");
    return;
  }
  const failed = [];
  for (const step of plan) {
    if (step.needsDatabase) {
      const why = databaseUnavailable();
      if (why !== null) {
        console.log(`⊘ ${step.label} : écarté — ${why}. La CI le lancera.`);
        continue;
      }
    }
    console.log(`→ tests ciblés : ${step.label}…`);
    const result = spawnSync(step.program, step.args, {
      cwd: `${ROOT}${step.cwd}`,
      stdio: "inherit",
      env: { ...process.env, ...(step.env ?? {}) },
    });
    if (result.status !== 0) failed.push(step.label);
  }
  if (failed.length > 0) {
    console.error(`\n✗ tests ciblés rouges : ${failed.join(" · ")}`);
    console.error("  Corriger, ou pousser sans eux : LFD_PREPUSH_SKIP_TESTS=1 git push");
    process.exit(1);
  }
  console.log("✓ tests ciblés verts.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
