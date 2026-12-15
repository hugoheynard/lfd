#!/usr/bin/env node
/**
 * Gate : **les sous-contextes de la Folie Shop ne s'atteignent que par leur
 * porte** (`documentation/folie-shop/plan-stock.md`, § 2, « La séparation
 * tenue par une porte »).
 *
 * `context-boundaries` et `prisma-model-ownership` raisonnent par bloc, et
 * le catalogue, les achats et le stock sont dans le même bloc : sans cette
 * porte, « aucun ne lit les tables de l'autre » se perdrait au premier
 * raccourci. Sur le modèle de `production-subcontexts`, en plus court : le
 * bloc naît propre, il n'a pas de dette à compter.
 *
 * ## Ce qu'elle refuse
 *
 * - **un import qui entre chez un autre sous-contexte ailleurs que par sa
 *   porte** : `<sous-contexte>/channels/**`, ou, du module Nest d'un
 *   sous-contexte (`<a>/*.module.ts`) au module Nest d'un autre
 *   (`<b>/*.module.ts`) — c'est ainsi qu'un module reçoit les lectures
 *   qu'un autre exporte. Les types comptent ; les tests aussi ;
 * - **un modèle `FolieShop*` lu ou écrit hors de son sous-contexte**, en
 *   Prisma (`.folieShopX.find…`) ou en SQL (`"folie_shop"."table"`) : chaque
 *   modèle a un propriétaire, dans `folie-shop-subcontexts.map.json` ;
 * - **un modèle du schéma sans propriétaire**, une entrée de carte qui ne
 *   désigne plus aucun modèle, un propriétaire inconnu ;
 * - **un dossier inconnu** sous `src/folie-shop/` : un sous-contexte neuf
 *   s'ajoute ici avant son premier fichier, sans quoi la porte ne le
 *   verrait pas.
 *
 * Exemptés : les fichiers à la racine du bloc (`folie-shop.module.ts`,
 * racine de composition), et `test/` : un e2e qui vérifie une ligne en base
 * doit pouvoir regarder dedans.
 *
 * Usage : `pnpm gate folie-shop-subcontexts`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { importsIn, resolveRelative } from "./lib/import-specifiers.mjs";
import { prismaSchemaSource } from "./lib/prisma-schema.mjs";
import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const SOURCES = "apps/lfd-api/src";
const BLOCK = "folie-shop";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const MAP_FILE = join(HERE, "folie-shop-subcontexts.map.json");

/** Les sous-contextes du bloc ; un dossier hors de cette liste est un problème. */
export const SUBCONTEXTS = Object.freeze(["catalogue", "purchasing", "stock"]);

/** Le sous-contexte d'un chemin sous `src/`, `"root"` à la racine du bloc, `null` hors du bloc. */
export function contextOf(path) {
  const parts = path.split("/");
  if (parts[0] !== BLOCK) return null;
  return parts.length === 2 ? "root" : parts[1];
}

/** Les commentaires citent des imports et des tables en prose : ils n'en sont pas. */
function withoutComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ""))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
}

/** Un module Nest de sous-contexte, à sa racine : `stock/stock.module.ts`. */
function isContextModule(path) {
  const parts = path.split("/");
  return parts.length === 3 && parts[2].endsWith(".module.ts");
}

/** Vrai si `target` est une porte du sous-contexte `context`, pour un import depuis `from`. */
function isDoor(from, target, context) {
  if (target.startsWith(`${BLOCK}/${context}/channels/`)) return true;
  return isContextModule(from) && isContextModule(target);
}

/** Les modèles du schéma `folie_shop`, avec leur accesseur Prisma et leur table. */
export function folieShopModels(schemaSource) {
  const models = [];
  for (const match of schemaSource.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
    if (!/@@schema\("folie_shop"\)/.test(match[2])) continue;
    const table = /@@map\("([^"]+)"\)/.exec(match[2])?.[1] ?? match[1];
    models.push({ name: match[1], accessor: match[1][0].toLowerCase() + match[1].slice(1), table });
  }
  return models;
}

const OPERATIONS = "find\\w*|count|aggregate|groupBy|create\\w*|update\\w*|upsert|delete\\w*";

/** La première position où un source touche un modèle, ou `undefined`. */
function touchIndex(clean, model) {
  const accessor = new RegExp(`\\.\\s*${model.accessor}\\s*\\.\\s*(?:${OPERATIONS})\\b`);
  const table = new RegExp(`"?folie_shop"?\\s*\\.\\s*"?${model.table}"?(?![\\w])`);
  const found = [accessor.exec(clean)?.index, table.exec(clean)?.index].filter(
    (index) => index !== undefined,
  );
  return found.length === 0 ? undefined : Math.min(...found);
}

/**
 * Le jugement, sur `{ path, source }` (chemins sous `src/`, ceux du bloc
 * seulement), la carte `{ models }` et les modèles du schéma. Rend
 * `{ problems, failures }` : des phrases, et des `{ path, line, message }`.
 */
export function analyse(files, map, models) {
  const problems = [];
  const failures = [];
  const owners = map.models ?? {};
  for (const model of models) {
    if (owners[model.name] === undefined)
      problems.push(
        `modèle ${model.name} sans propriétaire dans la carte : nomme son sous-contexte`,
      );
  }
  for (const [name, owner] of Object.entries(owners)) {
    if (!models.some((model) => model.name === name))
      problems.push(`modèle ${name} dans la carte mais absent du schéma folie_shop : retire-le`);
    if (!SUBCONTEXTS.includes(owner))
      problems.push(
        `modèle ${name} : propriétaire « ${owner} » inconnu (${SUBCONTEXTS.join(", ")})`,
      );
  }
  for (const { path, source } of files) {
    const own = contextOf(path);
    if (own === null || own === "root") continue;
    if (!SUBCONTEXTS.includes(own)) {
      problems.push(
        `${path} : le dossier « ${own} » n'est pas un sous-contexte connu — ajoute-le à la porte`,
      );
      continue;
    }
    const clean = withoutComments(source);
    for (const { specifier, index } of importsIn(clean)) {
      const target = resolveRelative(path, specifier, { extension: ".ts" });
      if (target === null) continue;
      const theirs = contextOf(target);
      if (theirs === null || theirs === "root" || theirs === own) continue;
      if (!isDoor(path, target, theirs)) {
        failures.push({
          path,
          line: lineAt(clean, index),
          message: `${own} → ${target} : entre chez « ${theirs} » par ses channels/, jamais par son intérieur`,
        });
      }
    }
    for (const model of models) {
      const owner = owners[model.name];
      if (owner === undefined || owner === own) continue;
      const at = touchIndex(clean, model);
      if (at !== undefined) {
        failures.push({
          path,
          line: lineAt(clean, at),
          message: `${model.name} appartient à « ${owner} » : lis-le par une lecture que son propriétaire publie`,
        });
      }
    }
  }
  return { problems, failures };
}

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

function main() {
  const sources = join(process.cwd(), SOURCES);
  const files = sourceFiles(join(sources, BLOCK)).map((file) => ({
    path: relative(sources, file).split("\\").join("/"),
    source: readFileSync(file, "utf8"),
  }));
  const map = JSON.parse(readFileSync(MAP_FILE, "utf8"));
  const { problems, failures } = analyse(files, map, folieShopModels(prismaSchemaSource()));
  if (problems.length > 0 || failures.length > 0) {
    console.error(`\n${FAIL} folie-shop-subcontexts\n`);
    for (const problem of problems) console.error(`  ${problem}`);
    for (const failure of failures)
      flag({ file: `${SOURCES}/${failure.path}`, line: failure.line, message: failure.message });
    console.error("");
    process.exit(1);
  }
  console.log(
    `${OK} folie-shop-subcontexts : ${files.length} fichiers, aucun sous-contexte n'entre chez un autre à côté de sa porte.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
