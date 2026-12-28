/**
 * **Les sous-contextes d'un bloc ne s'atteignent que par leur porte** — la
 * règle commune des portes `folie-shop-subcontexts` et
 * `folie-event-subcontexts`, réglée par bloc.
 *
 * `context-boundaries` et `prisma-model-ownership` raisonnent par bloc : deux
 * sous-contextes d'un même bloc ne s'y distinguent pas. Ces portes refusent :
 *
 * - **un import qui entre chez un autre sous-contexte ailleurs que par sa
 *   porte** : `<sous-contexte>/channels/**`, ou, du module Nest d'un
 *   sous-contexte (`<a>/*.module.ts`) au module Nest d'un autre
 *   (`<b>/*.module.ts`). Les types comptent ; les tests aussi ;
 * - **un modèle du schéma lu ou écrit hors de son sous-contexte**, en Prisma
 *   (`.modele.find…`) ou en SQL (`"schema"."table"`), d'après une carte
 *   modèle → propriétaire ;
 * - **un modèle sans propriétaire**, une entrée de carte qui ne désigne plus
 *   aucun modèle, un propriétaire inconnu ;
 * - **un dossier inconnu** sous le bloc : un sous-contexte neuf s'ajoute à la
 *   porte avant son premier fichier, sans quoi elle ne le verrait pas.
 *
 * Exemptés : les fichiers à la racine du bloc (racine de composition), et
 * `test/` : un e2e qui vérifie une ligne en base doit pouvoir regarder dedans.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { importsIn, resolveRelative } from "./import-specifiers.mjs";
import { prismaSchemaSource } from "./prisma-schema.mjs";
import { lineAt } from "./report.mjs";

const SOURCES = "apps/lfd-api/src";
const OPERATIONS = "find\\w*|count|aggregate|groupBy|create\\w*|update\\w*|upsert|delete\\w*";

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

/**
 * Les règles d'un bloc : `block` (dossier sous `src/`), `schema` (le schéma
 * Postgres) et `subcontexts` (les dossiers admis).
 */
export function blockSubcontexts({ block, schema, subcontexts }) {
  /** Le sous-contexte d'un chemin sous `src/`, `"root"` à la racine du bloc, `null` hors du bloc. */
  function contextOf(path) {
    const parts = path.split("/");
    if (parts[0] !== block) return null;
    return parts.length === 2 ? "root" : parts[1];
  }

  function isDoor(from, target, context) {
    if (target.startsWith(`${block}/${context}/channels/`)) return true;
    return isContextModule(from) && isContextModule(target);
  }

  /** Les modèles du schéma, avec leur accesseur Prisma et leur table. */
  function schemaModels(schemaSource) {
    const models = [];
    for (const match of schemaSource.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      if (!new RegExp(`@@schema\\("${schema}"\\)`).test(match[2])) continue;
      const table = /@@map\("([^"]+)"\)/.exec(match[2])?.[1] ?? match[1];
      models.push({
        name: match[1],
        accessor: match[1][0].toLowerCase() + match[1].slice(1),
        table,
      });
    }
    return models;
  }

  /** La première position où un source touche un modèle, ou `undefined`. */
  function touchIndex(clean, model) {
    const accessor = new RegExp(`\\.\\s*${model.accessor}\\s*\\.\\s*(?:${OPERATIONS})\\b`);
    const table = new RegExp(`"?${schema}"?\\s*\\.\\s*"?${model.table}"?(?![\\w])`);
    const found = [accessor.exec(clean)?.index, table.exec(clean)?.index].filter(
      (index) => index !== undefined,
    );
    return found.length === 0 ? undefined : Math.min(...found);
  }

  function mapProblems(owners, models) {
    const problems = [];
    for (const model of models) {
      if (owners[model.name] === undefined)
        problems.push(
          `modèle ${model.name} sans propriétaire dans la carte : nomme son sous-contexte`,
        );
    }
    for (const [name, owner] of Object.entries(owners)) {
      if (!models.some((model) => model.name === name))
        problems.push(`modèle ${name} dans la carte mais absent du schéma ${schema} : retire-le`);
      if (!subcontexts.includes(owner))
        problems.push(
          `modèle ${name} : propriétaire « ${owner} » inconnu (${subcontexts.join(", ")})`,
        );
    }
    return problems;
  }

  function fileFailures(path, own, source, owners, models) {
    const failures = [];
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
    return failures;
  }

  /**
   * Le jugement, sur `{ path, source }` (chemins sous `src/`, ceux du bloc
   * seulement), la carte `{ models }` et les modèles du schéma. Rend
   * `{ problems, failures }` : des phrases, et des `{ path, line, message }`.
   */
  function analyse(files, map, models) {
    const owners = map.models ?? {};
    const problems = mapProblems(owners, models);
    const failures = [];
    for (const { path, source } of files) {
      const own = contextOf(path);
      if (own === null || own === "root") continue;
      if (!subcontexts.includes(own)) {
        problems.push(
          `${path} : le dossier « ${own} » n'est pas un sous-contexte connu — ajoute-le à la porte`,
        );
        continue;
      }
      failures.push(...fileFailures(path, own, source, owners, models));
    }
    return { problems, failures };
  }

  return { contextOf, schemaModels, analyse };
}

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") ? [path] : [];
  });
}

/**
 * Lit le dépôt pour le bloc et rend le jugement : `{ count, problems,
 * failures }`, les chemins des fautes relatifs à `src/`. La porte l'affiche.
 */
export function judgeBlock(rules, { block, mapFile }) {
  const sources = join(process.cwd(), SOURCES);
  const files = sourceFiles(join(sources, block)).map((file) => ({
    path: relative(sources, file).split("\\").join("/"),
    source: readFileSync(file, "utf8"),
  }));
  const map = JSON.parse(readFileSync(mapFile, "utf8"));
  const verdict = rules.analyse(files, map, rules.schemaModels(prismaSchemaSource()));
  return { count: files.length, ...verdict };
}

export { SOURCES };
