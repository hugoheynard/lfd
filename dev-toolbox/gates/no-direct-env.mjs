#!/usr/bin/env node
/**
 * Gate : l'environnement ne se lit **que** via `AppConfig`.
 *
 * Deuxième filet, **indépendant d'ESLint** : un `// eslint-disable-next-line`
 * neutraliserait la règle lint, pas ce gate. Il détecte d'ailleurs aussi les
 * tentatives de désactivation de la règle.
 *
 * Usage : `pnpm gate no-direct-env` (branché en CI et dans le `pre-push`).
 *
 * ⚠️ Cette porte a existé PENDANT DES MOIS sans tourner nulle part. Sa liste de
 * dérogations n'avait pas suivi la croissance du dépôt — treize fichiers
 * légitimes la faisaient rougir —, donc la brancher l'aurait rendue rouge en
 * permanence, donc personne ne l'a branchée. Une porte qu'on n'ouvre jamais ne
 * garde rien, et coûte pourtant le prix de sa maintenance.
 *
 * La leçon vaut pour les quinze autres : une porte se branche le jour où elle
 * est écrite, ou elle ne se branche pas.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = process.cwd();
const SCAN_ROOTS = ["apps"];
const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  "client", // client Prisma généré
  "coverage",
  "out-tsc",
  ".turbo",
  ".angular",
]);

/**
 * Seuls fichiers autorisés (comparaison par suffixe → vaut pour tout backend).
 * Chaque dérogation doit être justifiée ici, sinon elle devient une porte
 * ouverte silencieuse.
 */
/**
 * Les **répertoires** hors application. Tout ce qu'ils contiennent lit
 * l'environnement librement : ce sont des CLI, pas le runtime — cf. la note sur
 * `prisma/` dans {@link ALLOWED_SUFFIXES}.
 */
const ALLOWED_DIRECTORIES = ["apps/lfd-api/prisma/"];

const ALLOWED_SUFFIXES = [
  // La passerelle elle-même, son test, et le harnais qui sème l'env des tests.
  "src/platform/config/app-config.ts",
  "src/platform/config/__tests__/app-config.spec.ts",
  "src/platform/config/__tests__/app-config-field-key.spec.ts",
  "test/setup-env.ts",
  // CLI Prisma : tourne hors du runtime Nest, AppConfig n'y est pas disponible.
  // Deux configs depuis que le référentiel a rejoint le processus : une par
  // base (`prisma.config.ts`).
  "prisma.config.ts",
  // Serveur SSR Angular : le front n'a pas encore de passerelle de config.
  // À retirer d'ici le jour où il en aura une (cf. todo.md).
  "src/server.ts",
  // Les LECTEURS d'environnement, extraits d'`AppConfig` pour que la passerelle
  // reste lisible. Ils SONT la porte — la liste ci-dessus nommait `app-config.ts`
  // sans nommer la moitié qu'on lui avait retirée, ce qui rendait la porte
  // impossible à passer au vert, donc impossible à brancher.
  "src/platform/config/env-readers.ts",
  "src/platform/config/__tests__/env-readers-media-url.spec.ts",
  "src/platform/config/__tests__/env-readers-r2.spec.ts",
  "src/platform/config/__tests__/env-readers-card-accounts.spec.ts",
  "src/platform/config/__tests__/env-readers-listen-url.spec.ts",
  // Sentry, chargé par `node --import` AVANT l'application : `AppConfig`
  // n'existe pas encore, et l'instrumentation doit précéder les modules
  // qu'elle observe.
  "src/platform/observability/sentry-instrument.ts",
  // Les scripts `prisma/` : des CLI qui tournent HORS du runtime Nest — seeds,
  // provisionnement, clonage. `AppConfig` n'y existe pas, et lui en fabriquer
  // une pour un script jetable serait un coût sans contrepartie.
  //
  // 🔴 **C'est le RÉPERTOIRE qui porte la dérogation, et il la porte enfin.**
  // Ce commentaire l'affirmait déjà, mais la liste énumérait les fichiers un par
  // un — quinze entrées, dont une survivante d'un fichier éclaté et une d'un
  // fichier supprimé. Chaque nouveau script de seed rendait la porte rouge sans
  // que rien de neuf ne lise l'environnement, et la réparation consistait à
  // rallonger la liste : une porte qu'on apprend à contourner par l'ajout.
  //
  // La règle est la frontière, pas l'inventaire : ce dossier dit « je suis hors
  // application », et c'est ce qui justifie la dérogation.
  // Configuration d'un lanceur de tests, pas de l'application.
  "playwright.config.ts",
];

/** Contournements cherchés dans le code (commentaires retirés au préalable). */
const CODE_PATTERNS = [
  [/\bprocess\s*\.\s*env\b/, "process.env"],
  [/\bprocess\s*\[\s*['"]env['"]\s*\]/, "process['env']"],
  [/\}\s*=\s*process\b/, "déstructuration de `process`"],
  [/=\s*process\s*;/, "liaison de `process` à une variable"],
  [/from\s+['"](?:node:)?process['"]/, "import depuis 'node:process'"],
  [/\b(?:globalThis|global)\s*\.\s*process\b/, "globalThis.process"],
];

/** Cherché dans la source brute : on ne peut pas se taire pour passer. */
const DISABLE_PATTERN = /eslint-disable[^\n]*no-restricted-(?:properties|syntax|imports)/;

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Comme `stripComments`, mais en blanchissant : les positions et les lignes restent. */
function maskComments(source) {
  const blank = (text) => text.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])(\/\/.*)$/gm, (_, before, comment) => before + blank(comment));
}

/** La ligne du premier motif, ou rien. */
function lineOf(text, pattern) {
  const match = pattern.exec(text);
  return match === null ? undefined : lineAt(text, match.index);
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) {
      continue;
    }
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else if (full.endsWith(".ts") && !full.endsWith(".d.ts")) {
      yield full;
    }
  }
}

function isAllowed(relPath) {
  const posix = relPath.split(/[\\/]/).join("/");
  return (
    ALLOWED_DIRECTORIES.some((directory) => posix.includes(directory)) ||
    ALLOWED_SUFFIXES.some((suffix) => posix.endsWith(suffix))
  );
}

const violations = [];

for (const root of SCAN_ROOTS) {
  const base = join(ROOT, root);
  try {
    statSync(base);
  } catch {
    continue;
  }
  for (const file of walk(base)) {
    const rel = relative(ROOT, file);
    const raw = readFileSync(file, "utf8");

    if (DISABLE_PATTERN.test(raw)) {
      violations.push([
        rel,
        lineOf(raw, DISABLE_PATTERN),
        "désactivation de la règle anti-process.env",
      ]);
    }
    if (isAllowed(rel)) {
      continue;
    }
    const code = stripComments(raw);
    const masked = maskComments(raw);
    for (const [pattern, label] of CODE_PATTERNS) {
      if (pattern.test(code)) {
        violations.push([rel, lineOf(masked, pattern), label]);
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`\n${FAIL} Accès direct à l'environnement détecté :\n`);
  for (const [file, line, label] of violations) {
    flag({ file, line, message: label });
  }
  console.error(
    "\nL’environnement se lit uniquement via AppConfig (src/platform/config/app-config.ts).\n",
  );
  process.exit(1);
}

console.log(`${OK} no-direct-env : aucun accès direct à process.env hors AppConfig`);
