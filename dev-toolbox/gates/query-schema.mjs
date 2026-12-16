#!/usr/bin/env node
/**
 * Gate : **un filtre de route a un schéma.**
 *
 * Sans schéma, le type TypeScript d'un `@Query` n'est qu'une promesse : un
 * filtre obligatoire oublié part en `undefined`, `?x=a&x=b` arrive en tableau,
 * et une valeur inconnue est ignorée — l'appelant reçoit la liste entière et la
 * prend pour le résultat filtré. Un agent ne peut pas s'en apercevoir.
 *
 * Elle lit l'arbre syntaxique de chaque source de `apps/lfd-api/src` et refuse :
 *
 * - un `@Query(…)` dont aucun argument n'est un `new Zod…(…)` ;
 * - sur une surface de l'équipe (`@AdminSurface`, `@AdminSelfSurface`), un filtre
 *   pris par son nom (`@Query("jour", …)`) ou un `ZodPublicQuery` : les deux
 *   laissent passer en silence un filtre mal orthographié ;
 * - un accès direct à `request.query` ou `req.query`, qui contournerait la
 *   règle.
 *
 * Ce qu'elle ne voit PAS : si le schéma est assez précis. Le nom inconnu, lui,
 * est refusé par `ZodQuery`.
 *
 * Usage : `pnpm gate query-schema`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { FAIL, OK, flag } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SRC = join(ROOT, "apps", "lfd-api", "src");
const SKIP_DIRS = new Set(["__tests__", "client"]);
const REQUEST_NAMES = new Set(["request", "req"]);

const isZodPipe = (node) =>
  ts.isNewExpression(node) &&
  ts.isIdentifier(node.expression) &&
  /^Zod/u.test(node.expression.text);

const isQueryDecorator = (node) =>
  ts.isDecorator(node) &&
  ts.isCallExpression(node.expression) &&
  ts.isIdentifier(node.expression.expression) &&
  node.expression.expression.text === "Query";

/** Pourquoi ce filtre laisserait passer un nom inconnu, ou `null`. */
function toleranceOf(decorator) {
  const [first] = decorator.expression.arguments;
  if (!isZodPipe(first)) return "prendre les filtres d'un bloc, pas un par un";
  return first.expression.text === "ZodPublicQuery"
    ? "`ZodPublicQuery` est réservé aux routes publiques"
    : null;
}

const isRawQuery = (node) =>
  ts.isPropertyAccessExpression(node) &&
  node.name.text === "query" &&
  ts.isIdentifier(node.expression) &&
  REQUEST_NAMES.has(node.expression.text);

/** Les filtres d'une source : combien ont un schéma, et où sont les autres. */
export function queryFiltersIn(source) {
  const tree = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest, true);
  const staff = /^@Admin(?:Self)?Surface\(/mu.test(source);
  const violations = [];
  let checked = 0;
  const refuse = (node, message) =>
    violations.push({
      line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
      message,
    });
  const visit = (node) => {
    if (isQueryDecorator(node)) {
      const tolerance = staff ? toleranceOf(node) : null;
      if (!node.expression.arguments.some(isZodPipe)) {
        refuse(node, `${node.getText(tree)} : ce filtre n'a pas de schéma`);
      } else if (tolerance !== null) {
        refuse(node, `${node.getText(tree)} : ${tolerance}`);
      } else {
        checked += 1;
      }
    } else if (isRawQuery(node)) {
      refuse(node, `\`${node.getText(tree)}\` lit les filtres sans schéma`);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return { checked, violations };
}

function* sources(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!SKIP_DIRS.has(entry)) yield* sources(full);
    } else if (entry.endsWith(".ts")) {
      yield full;
    }
  }
}

function main() {
  const found = [];
  let checked = 0;
  for (const path of sources(SRC)) {
    const source = readFileSync(path, "utf8");
    if (!/@Query\(|\.query\b/u.test(source)) continue;
    const result = queryFiltersIn(source);
    checked += result.checked;
    for (const violation of result.violations) {
      found.push({ file: relative(ROOT, path), ...violation });
    }
  }
  if (checked === 0) {
    console.error(`\n${FAIL} query-schema : aucun filtre lu, la porte ne voit plus rien.\n`);
    process.exit(1);
  }
  if (found.length > 0) {
    console.error(`\n${FAIL} query-schema\n`);
    for (const { file, line, message } of found) flag({ file, line, message });
    console.error(
      "\n   Décrire les filtres de la route d'un bloc, avec les briques de\n" +
        "   `platform/shared/http/query-filters.ts` :\n\n" +
        "     const listFilters = z.strictObject({ companyId: idFilter.optional() });\n" +
        "     @Query(new ZodQuery(listFilters)) filters: z.infer<typeof listFilters>\n",
    );
    process.exit(1);
  }
  console.log(`${OK} query-schema : ${String(checked)} filtre(s) de route, tous avec un schéma.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
