#!/usr/bin/env node
/**
 * Gate : **deux contrôleurs ne résolvent jamais la même route.**
 *
 * Nest ne refuse pas deux routes identiques : la première enregistrée gagne,
 * l'autre se tait. Une seconde application dans le même processus (la Folie
 * Shop) multiplie les occasions — le commerce est monté à plat (`admin/…`,
 * `shop/…`, `me`) — et une collision ne se verrait qu'en production, par une
 * réponse qui vient du mauvais contrôleur
 * (`documentation/folie-shop/plan-catalogue.md`, § 3 et § 8.1).
 *
 * Elle lit, pour chaque route de `apps/lfd-api/src` : le préfixe que
 * `RouterModule.register` monte sur le module qui DÉCLARE le contrôleur, le
 * chemin de `@Controller`, puis celui du décorateur de méthode. Un paramètre
 * en vaut un autre (`:id` = `:productId`).
 *
 * Ce qu'elle ne sait pas lire la fait échouer plutôt que se taire : un
 * argument de décorateur qu'elle ne résout pas, un contrôleur qu'aucun module
 * ne déclare, un arbre de `RouterModule` qu'elle ne parse pas.
 *
 * Ce qu'elle ne voit PAS : deux routes que Nest départage par l'ordre sans
 * qu'elles soient identiques (`/orders/:id` contre `/orders/export`) — ce
 * n'est pas une collision, c'est un ordre de déclaration.
 *
 * Usage : `pnpm gate route-collisions`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import {
  collisions,
  controllersOf,
  expandItems,
  identifierLists,
  modulesOf,
  normalisePath,
  routerPrefixes,
} from "./lib/route-table.mjs";
import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = process.cwd();
const SRC = "apps/lfd-api/src";
const SKIP_DIRS = new Set(["node_modules", "dist", "client", "__tests__"]);

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      yield* walk(path);
    } else if (entry.endsWith(".ts") && !entry.endsWith(".spec.ts")) {
      yield path;
    }
  }
}

function read() {
  const files = [...walk(join(ROOT, SRC))].map((path) => ({
    file: relative(ROOT, path),
    source: readFileSync(path, "utf8"),
  }));
  const problems = [];
  const prefixOf = new Map();
  const modulesOfController = new Map();
  const lists = new Map();
  for (const { source } of files) {
    for (const [name, items] of identifierLists(source)) lists.set(name, items);
  }
  for (const { file, source } of files) {
    if (source.includes("RouterModule.register(")) {
      const prefixes = routerPrefixes(source);
      if (prefixes === null) {
        problems.push({ file, message: "arbre de `RouterModule.register` illisible." });
      } else {
        for (const { module, prefix } of prefixes) prefixOf.set(module, prefix);
      }
    }
    for (const module of modulesOf(source)) {
      const controllers = expandItems(module.controllers, lists);
      if (controllers === null) {
        problems.push({
          file,
          message: `${String(module.className)} : liste \`controllers\` illisible.`,
        });
        continue;
      }
      for (const controller of controllers) {
        modulesOfController.set(controller, [
          ...(modulesOfController.get(controller) ?? []),
          module.className,
        ]);
      }
    }
  }
  return { files, problems, prefixOf, modulesOfController };
}

function routeTable() {
  const { files, problems, prefixOf, modulesOfController } = read();
  const routes = [];
  let controllerCount = 0;
  for (const { file, source } of files) {
    for (const controller of controllersOf(source)) {
      controllerCount += 1;
      const line = lineAt(source, controller.index);
      const modules = modulesOfController.get(controller.className) ?? [];
      if (controller.paths === null) {
        problems.push({ file, line, message: "chemin de `@Controller` illisible." });
        continue;
      }
      if (modules.length === 0) {
        problems.push({
          file,
          line,
          message: `${String(controller.className)} : aucun module ne le déclare.`,
        });
        continue;
      }
      const prefixes = [...new Set(modules.map((module) => prefixOf.get(module) ?? ""))];
      for (const route of controller.routes) {
        const where = `${file}:${String(lineAt(source, route.index))}`;
        if (route.paths === null) {
          problems.push({
            file,
            line: lineAt(source, route.index),
            message: "chemin de route illisible.",
          });
          continue;
        }
        for (const prefix of prefixes) {
          for (const base of controller.paths) {
            for (const path of route.paths) {
              routes.push({ method: route.method, path: normalisePath(prefix, base, path), where });
            }
          }
        }
      }
    }
  }
  return { routes, problems, controllerCount };
}

function main() {
  const { routes, problems, controllerCount } = routeTable();
  const found = collisions(routes);
  if (problems.length > 0) {
    console.error(`\n${FAIL} route-collisions : des routes ne se lisent pas.\n`);
    for (const problem of problems) flag(problem);
  }
  if (found.length > 0) {
    console.error(`\n${FAIL} route-collisions : deux contrôleurs résolvent la même route.\n`);
    for (const { key, routes: same } of found) {
      for (const route of same) {
        const [file, line] = route.where.split(":");
        flag({
          file,
          line: Number(line),
          message: `${key} — déclarée ${String(same.length)} fois.`,
        });
      }
    }
    console.error(
      "\n   Nest garde la première enregistrée et tait l'autre : changer le chemin de\n" +
        "   l'une, ou monter son bloc sous son préfixe (`RouterModule`).\n",
    );
  }
  if (problems.length > 0 || found.length > 0) process.exit(1);
  console.log(
    `${OK} route-collisions : ${String(routes.length)} route(s) de ${String(controllerCount)} contrôleur(s), aucune en double.`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
