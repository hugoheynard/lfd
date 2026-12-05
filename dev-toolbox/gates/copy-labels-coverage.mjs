#!/usr/bin/env node
/**
 * Gate : **chaque texte de la boutique a son libellé français** dans le
 * glossaire de l'éditeur des textes du back-office.
 *
 * L'éditeur nomme un texte par les segments de sa clé
 * (`deliveryAddress.free.empty.title` → « Vide — titre ») : chaque segment
 * doit figurer au glossaire (`textes-boutique/rules/glossary/`, réuni dans
 * `SHOP_COPY_GLOSSARY`) ou parmi les rôles génériques (`LABELS` de
 * `copy-labels.ts`). Sinon le personnel lit un identifiant mécanisé.
 *
 * ## Pourquoi une porte
 *
 * La spec `copy-labels.spec.ts` (« connaît chaque segment de chaque clé »)
 * tient la règle, mais elle ne tourne qu'en CI : six runs rouges entre le
 * 2026-11-29 et le 2026-12-05 pour un texte ajouté à la boutique sans son
 * libellé. Cette porte la transcrit en lecture statique, pour le `pre-push`.
 * La spec reste : la porte la double, elle ne la remplace pas.
 *
 * ## Ce qu'elle lit
 *
 * Le manifeste généré `shop-copy-manifest.json` de la boutique ; le premier
 * segment d'une clé est retiré quand il est l'espace, un segment tout en
 * chiffres est admis (« Élément n »). Les clés du glossaire sont lues par
 * l'AST TypeScript : les objets que `SHOP_COPY_GLOSSARY` étale, et `LABELS`.
 *
 * ## Ce qu'elle ne fait pas
 *
 * Elle ne juge pas la qualité du libellé, ni l'autre règle de la spec (aucun
 * identifiant brut dans un libellé) : celle-là demande d'exécuter `copyName`.
 * Un objet étalé qui ne serait pas un littéral exporté d'un fichier du
 * glossaire ferait échouer la porte plutôt que d'être deviné.
 *
 * Usage : `node dev-toolbox/gates/copy-labels-coverage.mjs`. Tests :
 * `node --test dev-toolbox/__tests__/copy-labels-coverage.test.mjs`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const RULES = "apps/lfd-backoffice-frontend/src/app/textes-boutique/rules";
export const MANIFEST = "apps/lfc-ecommerce-frontend/src/app/client/copy/shop-copy-manifest.json";
export const GLOSSARY_DIR = `${RULES}/glossary`;
export const GLOSSARY_INDEX = `${GLOSSARY_DIR}/shop-copy-glossary.ts`;
export const LABELS_FILE = `${RULES}/copy-labels.ts`;

const DIGITS = /^\d+$/u;

function propertyName(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) return name.text;
  return null;
}

/**
 * Les objets littéraux déclarés `const` au premier niveau d'une source :
 * `nom → { keys, spreads }`.
 */
export function objectConstants(source, fileName = "x.ts") {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const out = new Map();
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const init = declaration.initializer;
      if (!ts.isIdentifier(declaration.name) || init === undefined) continue;
      if (!ts.isObjectLiteralExpression(init)) continue;
      const keys = [];
      const spreads = [];
      for (const property of init.properties) {
        if (ts.isSpreadAssignment(property) && ts.isIdentifier(property.expression)) {
          spreads.push(property.expression.text);
        } else if (
          ts.isPropertyAssignment(property) ||
          ts.isShorthandPropertyAssignment(property)
        ) {
          const name = propertyName(property.name);
          if (name !== null) keys.push(name);
        }
      }
      out.set(declaration.name.text, { keys, spreads });
    }
  }
  return out;
}

/**
 * Les segments connus : les clés de `SHOP_COPY_GLOSSARY` (et des objets
 * qu'il étale) et celles de `LABELS`. `unresolved` : les étalements qu'aucun
 * fichier du glossaire ne déclare.
 */
export function knownSegments(glossaryFiles, labelsSource) {
  const constants = new Map();
  for (const source of glossaryFiles) {
    for (const [name, value] of objectConstants(source)) constants.set(name, value);
  }
  const known = new Set();
  const unresolved = [];
  const root = constants.get("SHOP_COPY_GLOSSARY");
  if (root === undefined) unresolved.push("SHOP_COPY_GLOSSARY");
  for (const key of root?.keys ?? []) known.add(key);
  for (const spread of root?.spreads ?? []) {
    const value = constants.get(spread);
    if (value === undefined) unresolved.push(spread);
    for (const key of value?.keys ?? []) known.add(key);
  }
  const labels = objectConstants(labelsSource).get("LABELS");
  if (labels === undefined) unresolved.push("LABELS");
  for (const key of labels?.keys ?? []) known.add(key);
  return { known, unresolved };
}

/** Les segments d'une clé à nommer : sans l'espace en tête, sans les rangs. */
export function segmentsToName(key, space) {
  const segments = key.split(".");
  const inner = segments[0] === space ? segments.slice(1) : segments;
  return inner.filter((segment) => !DIGITS.test(segment));
}

/** Le verdict, pur : un écart par segment inconnu, à la première clé qui le porte. */
export function verdict(manifestText, known) {
  const manifest = JSON.parse(manifestText);
  const failures = [];
  const seen = new Set();
  let keys = 0;
  for (const space of manifest.spaces ?? []) {
    for (const entry of space.entries ?? []) {
      keys += 1;
      for (const segment of segmentsToName(entry.key, space.space)) {
        if (known.has(segment) || seen.has(segment)) continue;
        seen.add(segment);
        const index = manifestText.indexOf(`"key": "${entry.key}"`);
        failures.push({
          file: MANIFEST,
          line: index < 0 ? 1 : lineAt(manifestText, index),
          message:
            `le segment « ${segment} » (clé ${entry.key}) n'a pas de libellé français — ` +
            `l'ajouter au glossaire (${GLOSSARY_DIR}/glossary-<initiale>.ts), ` +
            "en disant ce que le texte EST",
        });
      }
    }
  }
  return { failures, keys };
}

function main() {
  const root = process.cwd();
  const read = (path) => readFileSync(join(root, path), "utf8");
  const glossaryFiles = readdirSync(join(root, GLOSSARY_DIR))
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".spec.ts"))
    .map((name) => read(`${GLOSSARY_DIR}/${name}`));
  const { known, unresolved } = knownSegments(glossaryFiles, read(LABELS_FILE));
  const { failures, keys } = verdict(read(MANIFEST), known);
  for (const name of unresolved) {
    // sans ligne : un objet absent n'a pas d'endroit, c'est son absence qui est fautive
    failures.push({
      file: GLOSSARY_INDEX,
      message: `« ${name} » introuvable comme objet littéral — la porte ne sait plus lire le glossaire, la corriger`,
    });
  }
  if (keys === 0 || known.size === 0) {
    // sans ligne : la porte ne lit plus rien, aucune ligne ne porte ce silence
    failures.push({
      file: MANIFEST,
      message: `aucune clé (${keys}) ou aucun segment connu (${known.size}) — le manifeste ou le glossaire a déménagé ? corriger la porte`,
    });
  }
  if (failures.length > 0) {
    console.error(`\n${FAIL} copy-labels-coverage\n`);
    for (const failure of failures) flag(failure);
    console.error(
      `\n  ${failures.length} écart(s). Chaque segment d'une clé de la boutique a son libellé ` +
        "français (copy-labels.spec.ts, « le glossaire couvre tout le manifeste »).\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} copy-labels-coverage : ${keys} clé(s), ${known.size} segment(s) connus, aucun sans libellé.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
