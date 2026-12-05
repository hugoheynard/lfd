#!/usr/bin/env node
/**
 * Gate : **tout écran du back-office figure dans la table des droits**, et
 * sous le droit qu'elle annonce.
 *
 * La table `SCREENS` de `src/app/__tests__/app.routes.spec.ts` est la
 * décision « quel droit ouvre quel écran ». Un écran ajouté à l'arbre sans y
 * être inscrit ne se voit pas à la relecture : il se voit le jour où quelqu'un
 * l'ouvre et récolte des 403. La spec le tient, mais seulement en CI — trois
 * runs rouges (2026-11-24 → 2026-12-05) pour un écran neuf oublié dans la
 * table. Cette porte transcrit ses quatre invariants en lecture statique,
 * pour le `pre-push` ; la spec reste, la porte la double.
 *
 * ## Ce que la porte refuse
 *
 * 1. un écran (route à `loadComponent` ou `component`) dont le chemin complet
 *    manque à `SCREENS` ;
 * 2. une entrée de `SCREENS` qui ne désigne plus aucun écran ;
 * 3. un écran dont les gardes ne déclarent pas EXACTEMENT le droit annoncé
 *    (`null` et `OPEN` : aucun garde de permission) ;
 * 4. un écran `null` (hérite) sans aucun ancêtre gardé.
 *
 * ## Ce qu'elle ne fait pas
 *
 * Elle lit l'arbre sans l'exécuter (`route-access-table-tree.mjs`). Un garde
 * dont les permissions sortent d'un appel — `anyPermissionGuard(
 * ...adminEntryPermissions())` — n'est pas comparé (règle 3) : il est compté
 * et nommé à chaque passage, et la spec reste seule juge.
 * Elle rejoue les `fileReplacements` de la configuration que la cible `test`
 * d'`angular.json` compile (`development`) : l'écran `dev` y existe, comme
 * pour la spec. Le décompte des ressources de `grant-chips.spec.ts`
 * n'est pas transcrit : c'est un chiffre recopié à la main, une porte qui le
 * recalculerait ne ferait que déplacer le chiffre.
 *
 * Usage : `node dev-toolbox/gates/route-access-table.mjs`. Tests :
 * `node --test dev-toolbox/__tests__/route-access-table.test.mjs`.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { FAIL, OK, flag } from "./lib/report.mjs";
import { flattenRoutes, moduleLoader } from "./route-access-table-tree.mjs";

const PROJECT = "apps/lfd-backoffice-frontend";
const APP = `${PROJECT}/src/app`;
const ANGULAR_JSON = `${PROJECT}/angular.json`;
export const ROUTES_FILE = `${APP}/app.routes.ts`;
export const TABLE_FILE = `${APP}/__tests__/app.routes.spec.ts`;
const OPEN = "open";
const MIN_SCREENS = 20;

const keyOfAccess = (access) =>
  typeof access === "string" ? access : (access.anyOf ?? []).join(" | ");

/** La forme comparable d'un accès, comme `accessKey` de la spec. */
export function accessKey(access) {
  if (access === null || access === OPEN || access === undefined) return null;
  if (Array.isArray(access))
    return access.length === 0 ? null : access.map(keyOfAccess).join(" + ");
  return keyOfAccess(access);
}

function accessOf(node) {
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isIdentifier(node) && node.text === "OPEN") return OPEN;
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(accessOf);
  if (ts.isObjectLiteralExpression(node)) {
    const anyOf = node.properties.find((p) => p.name?.text === "anyOf");
    if (anyOf && ts.isArrayLiteralExpression(anyOf.initializer)) {
      return {
        anyOf: anyOf.initializer.elements.map((e) => (ts.isStringLiteral(e) ? e.text : "?")),
      };
    }
  }
  return "?";
}

/** La table `SCREENS` : `chemin → { access, line }`, ou `null` si introuvable. */
export function readTable(source) {
  const file = ts.createSourceFile(TABLE_FILE, source, ts.ScriptTarget.Latest, true);
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const d of statement.declarationList.declarations) {
      if (!ts.isIdentifier(d.name) || d.name.text !== "SCREENS" || !d.initializer) continue;
      const object = d.initializer;
      if (!ts.isObjectLiteralExpression(object)) return null;
      const table = new Map();
      for (const p of object.properties) {
        if (!ts.isPropertyAssignment(p)) continue;
        const line = file.getLineAndCharacterOfPosition(p.getStart(file)).line + 1;
        table.set(p.name.text, { access: accessOf(p.initializer), line });
      }
      return table;
    }
  }
  return null;
}

/** Les permissions déclarées d'une route, ou `undefined` si un garde est illisible. */
function declared(route) {
  if (route.guards.some((g) => g.unknown)) return undefined;
  return route.guards.filter((g) => !g.other).map((g) => g.permission ?? { anyOf: g.anyOf });
}

const ancestorsOf = (path) => {
  const segments = path.split("/");
  return segments.slice(0, -1).map((_, i) => segments.slice(0, i + 1).join("/"));
};

/** Le verdict, pur : `{ failures, screens, uncompared }`. */
export function verdict(routes, table) {
  const failures = [];
  for (const r of routes.filter((route) => route.unresolved)) {
    failures.push({
      file: r.file,
      line: r.line,
      message: `${r.unresolved} illisible sans exécuter le code — écrire un littéral, ou apprendre à la porte à le lire`,
    });
  }
  const screens = routes.filter((r) => r.screen && !r.unresolved);
  const live = new Set(screens.map((s) => s.path));
  const uncompared = [];
  for (const s of screens) {
    const entry = table.get(s.path);
    if (entry === undefined) {
      failures.push({
        file: s.file,
        line: s.line,
        message: `écran « ${s.path} » absent de la table des droits — l'inscrire dans SCREENS (${TABLE_FILE}) avec son droit, null s'il hérite, OPEN s'il est ouvert exprès`,
      });
      continue;
    }
    const permissions = declared(s);
    if (permissions === undefined) {
      uncompared.push(s.path);
    } else if (accessKey(permissions) !== accessKey(entry.access)) {
      failures.push({
        file: s.file,
        line: s.line,
        message: `écran « ${s.path} » gardé par ${accessKey(permissions) ?? "aucun droit"}, la table annonce ${accessKey(entry.access) ?? "aucun droit"} — aligner le garde ou la table`,
      });
    }
  }
  const guarded = new Set(
    screens.filter((s) => (declared(s) ?? [1]).length > 0).map((s) => s.path),
  );
  for (const [path, { access, line }] of table) {
    if (!live.has(path)) {
      failures.push({
        file: TABLE_FILE,
        line,
        message: `« ${path} » ne désigne plus aucun écran — retirer l'entrée de SCREENS, ou corriger son chemin`,
      });
    } else if (access === null && !ancestorsOf(path).some((a) => guarded.has(a))) {
      failures.push({
        file: TABLE_FILE,
        line,
        message: `« ${path} » hérite (null) mais aucun ancêtre n'est gardé — lui donner son droit`,
      });
    }
  }
  return { failures, screens: screens.length, uncompared };
}

/**
 * Les remplacements de fichiers du build que la cible `test` compile
 * (`buildTarget: "::development"`), en chemins depuis la racine.
 */
export function testReplacements(angularJson) {
  const projects = Object.values(JSON.parse(angularJson).projects ?? {});
  const architect = projects[0]?.architect ?? {};
  const target = architect.test?.options?.buildTarget ?? "";
  const configuration = target.split(":").at(-1) ?? "";
  const replacements = architect.build?.configurations?.[configuration]?.fileReplacements ?? [];
  return new Map(replacements.map((r) => [`${PROJECT}/${r.replace}`, `${PROJECT}/${r.with}`]));
}

function main() {
  const load = moduleLoader(undefined, testReplacements(readFileSync(ANGULAR_JSON, "utf8")));
  const module = load(ROUTES_FILE);
  const init = module.constants.get("routes");
  const routes = init ? flattenRoutes(init, module, load) : [];
  const table = readTable(readFileSync(TABLE_FILE, "utf8"));
  const result = verdict(routes, table ?? new Map());
  const { failures } = result;
  if (table === null || table.size === 0 || result.screens < MIN_SCREENS) {
    // sans ligne : la porte ne lit plus rien, aucune ligne ne porte ce silence
    failures.push({
      file: table === null ? TABLE_FILE : ROUTES_FILE,
      message: `table (${table?.size ?? "introuvable"}) ou écrans (${result.screens}) illisibles — l'arbre ou la table a déménagé ? corriger la porte`,
    });
  }
  if (failures.length > 0) {
    console.error(`\n${FAIL} route-access-table\n`);
    for (const failure of failures) flag(failure);
    console.error(
      `\n  ${failures.length} écart(s). Tout écran du back-office a son droit dans la table ` +
        "(app.routes.spec.ts, SCREENS).\n",
    );
    process.exit(1);
  }
  const skipped =
    result.uncompared.length > 0
      ? ` (gardes calculés, droit non comparé : ${result.uncompared.join(", ")})`
      : "";
  console.log(
    `${OK} route-access-table : ${result.screens} écran(s), tous dans la table, droits conformes${skipped}.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
