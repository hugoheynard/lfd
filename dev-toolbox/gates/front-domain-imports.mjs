#!/usr/bin/env node
/**
 * Gate : **deux métiers d'un front ne se tiennent pas l'un l'autre.**
 *
 * Au back-office, trente paires de dossiers s'importent dans les deux sens
 * (compté le 2026-12-24) : on ne peut plus en déplacer ni en charger une seule
 * sans l'autre. Les fronts de Folie Event n'en ont aucune, et la porte les y
 * garde.
 *
 * ## Ce que la porte refuse, entre les dossiers de premier niveau de `src/app`
 *
 * - **un cycle**, direct ou par des intermédiaires ;
 * - **un dossier de base** (`BASE`) qui importe un écran ;
 * - **un dossier qui importe la racine de l'app** (`app.routes`, `app.config`,
 *   `app`) : la racine connaît tous les écrans, un cycle s'y cacherait ;
 * - dès qu'un front a un dossier `features/`, **toute flèche hors de la matrice**
 *   de `documentation/front/regles-angular.md`, § 2, dont un métier qui en
 *   importe un autre.
 *
 * ## Ce qu'elle laisse passer
 *
 * Sans `features/`, un écran peut en assembler un autre (`event-page` monte
 * `purchase-form`) : la porte ne sait pas distinguer un bloc d'un métier. Les
 * specs et leurs fixtures ne comptent pas : elles ne partent pas en production.
 * La boutique et le back-office n'y sont pas : ils y entreraient avec une dette.
 *
 * Usage : `pnpm gate front-domain-imports`. Tests :
 * `node --test dev-toolbox/__tests__/front-domain-imports.test.mjs`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { importsIn, resolveRelative } from "./lib/import-specifiers.mjs";
import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

/** Les fronts gardés, et leurs dossiers de base : ceux que tout écran peut lire. */
export const FRONTS = {
  "apps/folie-event-public-frontend/src/app": { base: ["shared"] },
  "apps/folie-event-door/src/app": { base: ["data", "device"] },
};

/** Ce que chaque couche peut importer, quand le front est rangé par métier. */
const LAYERS = {
  shell: ["domain", "shared"],
  features: ["domain", "shared"],
  domain: ["domain", "shared"],
  shared: ["shared"],
};

const APP_ROOT = /^app(\.routes|\.config)?(\.server)?(\.ts)?$/;

/** Le dossier qui compte pour la règle : `features/<métier>`, sinon le premier niveau. */
export function zoneOf(path) {
  const parts = path.split("/");
  if (parts.length === 1) return null;
  return parts[0] === "features" && parts.length > 2 ? `features/${parts[1]}` : parts[0];
}

/** Blanchit les commentaires sans déplacer les lignes. */
function withoutComments(source) {
  const blank = (text) => text.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])\/\/[^\n]*/g, (all, lead) => lead + blank(all.slice(lead.length)));
}

/** Les imports qui passent d'un dossier à un autre, ou à la racine de l'app. */
export function crossings(files, root = "src/app") {
  const found = [];
  for (const { path, source } of files) {
    const from = zoneOf(path);
    if (from === null) continue;
    const text = withoutComments(source);
    for (const { specifier, index } of importsIn(text)) {
      const target = resolveRelative(path, specifier, { root });
      if (target === null) continue;
      const to = zoneOf(target);
      if (to !== from) found.push({ path, line: lineAt(text, index), from, to, target });
    }
  }
  return found;
}

/** Le chemin le plus court de `start` à `goal` dans le graphe, ou `null`. */
function pathBetween(graph, start, goal) {
  const queue = [[start]];
  const seen = new Set([start]);
  while (queue.length > 0) {
    const path = queue.shift();
    const last = path[path.length - 1];
    if (last === goal) return path;
    for (const next of graph.get(last) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...path, next]);
    }
  }
  return null;
}

/** Le refus d'une flèche par les couches, ou `null`. */
function layerRefusal({ from, to, target }) {
  const layer = from.split("/")[0];
  const targetLayer = to.split("/")[0];
  const allowed = LAYERS[layer];
  if (allowed === undefined) return `\`${layer}\` n'est pas une couche connue`;
  if (allowed.includes(targetLayer)) return null;
  if (layer === "shell" && /\.routes(\.ts)?$/.test(target)) return null;
  if (layer === "features" && targetLayer === "features") {
    return `le métier \`${from}\` importe le métier \`${to}\` — monter le commun dans domain/ ou shared/, ou naviguer`;
  }
  return `\`${from}\` importe \`${to}\` — cette couche ne lit que ${allowed.join(", ")}`;
}

/** Le verdict d'un front, pur : `[{ file, line, message }]`, chemins relatifs à `src/app`. */
export function verdict(files, { base = [], root } = {}) {
  const arrows = crossings(files, root);
  const layered = files.some(({ path }) => path.startsWith("features/"));
  const graph = new Map();
  for (const { from, to } of arrows) {
    if (to !== null) graph.set(from, (graph.get(from) ?? new Set()).add(to));
  }
  const failures = [];
  for (const arrow of arrows) {
    const { path: file, line, from, to, target } = arrow;
    const refuse = (message) => failures.push({ file, line, message });
    if (to === null) {
      if (APP_ROOT.test(target)) refuse(`\`${from}\` importe la racine de l'app (${target})`);
      continue;
    }
    const refusal = layered ? layerRefusal(arrow) : null;
    if (refusal !== null) {
      refuse(refusal);
      continue;
    }
    if (base.includes(from) && !base.includes(to)) {
      refuse(`le dossier de base \`${from}\` importe l'écran \`${to}\``);
      continue;
    }
    const back = pathBetween(graph, to, from);
    if (back !== null) refuse(`ferme un cycle : ${[from, ...back].join(" → ")}`);
  }
  return failures;
}

/** Les sources d'un front, sans les specs ni leurs fixtures. */
function sources(dir, prefix = "") {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      return entry.name === "__tests__" ? [] : sources(join(dir, entry.name), `${path}/`);
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".spec.ts")) return [];
    return [{ path, source: readFileSync(join(dir, entry.name), "utf8") }];
  });
}

function main() {
  let read = 0;
  const failures = [];
  for (const [root, { base }] of Object.entries(FRONTS)) {
    const files = sources(join(process.cwd(), root));
    read += files.length;
    for (const failure of verdict(files, { base, root })) {
      failures.push({ ...failure, file: `${root}/${failure.file}` });
    }
  }
  if (failures.length > 0) {
    console.error(`\n${FAIL} front-domain-imports\n`);
    for (const { file, line, message } of failures) flag({ file, line, message });
    console.error(`\n  ${failures.length} import(s) refusé(s) entre dossiers d'un front.\n`);
    process.exit(1);
  }
  console.log(
    `${OK} front-domain-imports : ${read} fichiers de ${Object.keys(FRONTS).length} fronts, aucun dossier n'en tient un autre en retour.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
