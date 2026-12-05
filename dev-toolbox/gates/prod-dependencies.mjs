#!/usr/bin/env node
/**
 * Gate : **tout paquet que le code de l'API importe est une dépendance de
 * production.**
 *
 * L'image de l'API se construit par `pnpm deploy --prod` (`apps/lfd-api/Dockerfile`) :
 * elle ne contient que les `dependencies` de `apps/lfd-api/package.json`. Un
 * paquet importé par `src/` mais déclaré en `devDependencies` est présent
 * partout ailleurs — poste, tests unitaires, e2e, démarrage local — et absent
 * de la seule place qui compte : l'API s'arrête au démarrage, en production.
 *
 * C'est arrivé le 2026-12-05 : `pg`, importé par la connexion d'écoute des
 * estampilles, était en `devDependencies` ; la production n'a pas démarré
 * pendant une heure, alors que toutes les vérifications étaient vertes.
 *
 * ## Ce que la porte refuse
 *
 * Dans `apps/lfd-api/src` (hors tests, `*.spec.ts` et `__tests__/`), tout
 * import ou ré-export **de valeur** (`import … from`, `export … from`,
 * `import("…")`) d'un paquet qui n'est pas dans `dependencies`. Un import de
 * **type** seul (`import type`, ou des accolades qui ne nomment que des
 * `type …`) est effacé à la compilation : il n'est pas compté. Les modules
 * de Node (`node:fs`, `fs`…) et les chemins relatifs non plus.
 *
 * ## Ce qu'elle ne voit pas
 *
 * `require(…)` et `import x = require(…)` (le code est en ESM), un paquet
 * chargé par un nom calculé (`import(variable)`), une dépendance transitive
 * qu'un paquet de production oublierait de déclarer, ni les autres apps et
 * `packages/**`. Elle lit des imports, pas l'image : seule la construction
 * de l'image prouve qu'elle démarre.
 *
 * Usage : `pnpm gate prod-dependencies`. Tests :
 * `node --test dev-toolbox/__tests__/prod-dependencies.test.mjs`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag } from "./lib/report.mjs";

const SRC = "apps/lfd-api/src";
const MANIFEST = "apps/lfd-api/package.json";

const SKIPPED = [
  /\/__tests__\//,
  /\.spec\.ts$/,
  // Le client Prisma généré : plusieurs mégaoctets, et ses imports sont ceux de
  // `@prisma/client`, dépendance de production tenue par `prisma generate`.
  /^apps\/lfd-api\/src\/platform\/database\/client\//,
];

const BUILTINS = new Set(builtinModules);

/** Les commentaires citent des paquets pour les expliquer : on les blanchit. */
export function withoutComments(source) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, lead) => lead + blank(m.slice(lead.length)));
}

/** Le nom de paquet d'un spécificateur, ou `null` s'il n'en désigne pas un. */
export function packageOf(specifier) {
  if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("node:")) {
    return null;
  }
  const parts = specifier.split("/");
  const name = specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
  return BUILTINS.has(name) ? null : name;
}

// La clause se borne aux caractères d'une liste d'import (pas de `;`) : sans
// cette borne, une recherche paresseuse sur tout le fichier s'emballe.
const STATIC = /^[ \t]*(import|export)\s+(type\s+)?([^;"'`]*?)\s*from\s*["']([^"']+)["']/gm;
const BARE_IMPORT = /^[ \t]*import\s+["']([^"']+)["']/gm;
const DYNAMIC = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

/** Des accolades qui ne nomment que des types : `{ type A, type B }`. */
function onlyTypes(clause) {
  const braces = clause.match(/^\{([\s\S]*)\}$/);
  if (braces === null) {
    return false;
  }
  const names = braces[1]
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  return names.length > 0 && names.every((name) => name.startsWith("type "));
}

const lineOf = (source, index) => source.slice(0, index).split("\n").length;

/** Les paquets importés en valeur par une source : `{ line, name }`. */
export function valueImports(source) {
  const text = withoutComments(source);
  const found = [];
  for (const match of text.matchAll(STATIC)) {
    const [, , typeOnly, clause, specifier] = match;
    if (typeOnly !== undefined || onlyTypes(clause.trim())) {
      continue;
    }
    const name = packageOf(specifier);
    if (name !== null) {
      found.push({ line: lineOf(text, match.index), name });
    }
  }
  for (const pattern of [BARE_IMPORT, DYNAMIC]) {
    for (const match of text.matchAll(pattern)) {
      const name = packageOf(match[1]);
      if (name !== null) {
        found.push({ line: lineOf(text, match.index), name });
      }
    }
  }
  return found;
}

/** Les manquants d'une source, au regard des dépendances de production. */
export function missingIn(source, dependencies) {
  return valueImports(source).filter((entry) => !dependencies.has(entry.name));
}

function sourceFiles(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return /\.(?:m?ts)$/.test(entry) && !entry.endsWith(".d.ts") ? [path] : [];
  });
}

/** Les cas témoins, rejoués à chaque exécution : une porte qui ne voit plus rien se tait. */
export const WITNESSES = [
  [`import { Client } from "pg";`, ["pg"]],
  [`import pg from "pg";`, ["pg"]],
  [`import type { Client } from "pg";`, []],
  [`import { type Client } from "pg";`, []],
  [`export { thing } from "zod";`, ["zod"]],
  [`const m = await import("sharp");`, ["sharp"]],
  [`import "reflect-metadata";`, ["reflect-metadata"]],
  [`import { readFileSync } from "node:fs";`, []],
  [`import { join } from "path";`, []],
  [`import { x } from "./local.js";`, []],
  [`import { Injectable } from "@nestjs/common";`, []],
  [`import { LRUCache } from "lru-cache";`, []],
  [`// import { Client } from "pg";`, []],
  [`import { a } from "@scope/pkg/sub";`, ["@scope/pkg"]],
];

/** Les cas témoins dont la détection a dérivé : `[source, attendu, obtenu]`. */
export function brokenWitnesses(find = missingIn) {
  const deps = new Set(["@nestjs/common", "lru-cache"]);
  return WITNESSES.flatMap(([source, expected]) => {
    const got = find(source, deps).map((entry) => entry.name);
    return JSON.stringify(got) === JSON.stringify(expected) ? [] : [[source, expected, got]];
  });
}

/** Le verdict, pur : `{ file, line, message }` pour chaque import hors production. */
export function verdict(files, dependencies, devOnly) {
  const failures = [];
  for (const { path, source } of files) {
    if (SKIPPED.some((pattern) => pattern.test(path))) continue;
    for (const entry of missingIn(source, dependencies)) {
      const where = devOnly.has(entry.name)
        ? "déclaré en devDependencies"
        : "absent de package.json";
      failures.push({
        file: path,
        line: entry.line,
        message:
          `importe « ${entry.name} », ${where} — l'image de production ne l'a pas : ` +
          `le déplacer dans les \`dependencies\` de ${MANIFEST}, ou ne l'importer qu'en \`import type\``,
      });
    }
  }
  return failures;
}

function main() {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const manifest = JSON.parse(readFileSync(join(root, MANIFEST), "utf8"));
  const dependencies = new Set(Object.keys(manifest.dependencies ?? {}));
  const devOnly = new Set(Object.keys(manifest.devDependencies ?? {}));
  const files = sourceFiles(join(root, SRC)).map((file) => ({
    path: relative(root, file).replace(/\\/g, "/"),
    source: readFileSync(file, "utf8"),
  }));
  const read = files.filter(({ path }) => !SKIPPED.some((pattern) => pattern.test(path))).length;
  const broken = brokenWitnesses();
  const failures = verdict(files, dependencies, devOnly);
  if (broken.length > 0 || failures.length > 0 || read === 0) {
    console.error(`\n${FAIL} prod-dependencies\n`);
    for (const [source, expected, got] of broken) {
      // sans ligne : un cas témoin est rejoué en mémoire, il n'a pas d'endroit dans le code lu
      flag({
        file: "dev-toolbox/gates/prod-dependencies.mjs",
        message: `cas témoin faux : ${source} — attendu ${JSON.stringify(expected)}, obtenu ${JSON.stringify(got)} ; corriger la détection`,
      });
    }
    if (read === 0) {
      // sans ligne : la porte n'a rien lu, il n'y a pas de fichier fautif
      flag({ file: SRC, message: "aucun fichier lu — le dossier a déménagé ? corriger SRC" });
    }
    for (const failure of failures) flag(failure);
    console.error(
      "\n  L'image de l'API ne contient que les `dependencies` (`pnpm deploy --prod`) : un paquet\n" +
        "  importé par `src/` hors des tests doit y être, sans quoi l'API s'arrête au démarrage en production.\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} prod-dependencies : ${read} fichier(s) lus, tout paquet importé est une dépendance de production.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
