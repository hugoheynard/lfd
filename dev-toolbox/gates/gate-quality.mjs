#!/usr/bin/env node
/**
 * Porte : **une porte rouge dit où, pourquoi, et comment en sortir** — au même
 * format partout.
 *
 * Le lanceur (`lint/run.mjs`) affiche sous toute porte rouge sa règle, sa doc
 * et la commande pour la relancer ; une porte n'a donc à dire que l'endroit.
 * Cette porte tient les quatre conditions pour que ce soit vrai :
 *
 * 1. **Un seul jeu de symboles** — ✗ et ✓, ceux de `lib/report.mjs`. Aucune
 *    autre croix ni coche (`FOREIGN_SYMBOLS`) dans une porte : une sortie se filtre sur un symbole.
 * 2. **Une doc** — chaque entrée de `lint/lint-backend.json` nomme `doc`, la
 *    doc qui fonde la règle (le lanceur refuse déjà un chemin mort).
 * 3. **Un endroit par `flag()`** — chaque script de porte importe
 *    `./lib/report.mjs` et signale ses violations par `flag()`, qui écrit
 *    `chemin:ligne  message` et pose l'annotation GitHub sur la ligne en CI.
 * 4. **Une ligne** — chaque appel `flag({ … })` écrit en littéral nomme
 *    `line`. Un appel qui passe une variable (`flag(failure)`) relaie un
 *    objet construit par la détection : la règle porte sur ce littéral-là. Une violation
 *    qui n'a vraiment pas de ligne (une entrée de liste admise devenue
 *    inutile, un fichier manquant) le dit sur la ligne qui précède l'appel :
 *    `// sans ligne : <raison>`.
 *
 * Il n'y a pas de dette : toutes les portes sont au format, et une porte
 * neuve naît au format ou échoue.
 *
 * Usage : `pnpm gate gate-quality`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const HERE = fileURLToPath(new URL(".", import.meta.url));

/** Écrits par leur code : la porte ne doit pas se refuser elle-même. */
export const FOREIGN_SYMBOLS = ["\u2716", "\u274C", "\u2705", "\u2714"];
const REPORT_IMPORT = /from\s+["']\.\/lib\/report\.mjs["']/u;
const NO_LINE = /\/\/\s*sans ligne\s*:\s*\S/u;

/** Les symboles étrangers d'une source : `[{ line, symbol }]`. */
export function foreignSymbols(source) {
  const found = [];
  for (const symbol of FOREIGN_SYMBOLS) {
    let index = source.indexOf(symbol);
    while (index !== -1) {
      found.push({ line: lineAt(source, index), symbol });
      index = source.indexOf(symbol, index + symbol.length);
    }
  }
  return found.sort((a, b) => a.line - b.line);
}

/** Le texte des arguments d'un appel dont la parenthèse ouvrante est à `open`. */
function argumentsAt(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "(") depth += 1;
    else if (source[i] === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  return source.slice(open + 1);
}

/**
 * Les appels `flag(…)` d'une source : `[{ line, hasLine, excused }]`.
 * `hasLine` : le littéral nomme `line` ; `excused` : la ligne qui précède
 * porte `// sans ligne : <raison>`.
 */
export function flagCalls(source) {
  const calls = [];
  const lines = source.split("\n");
  for (const match of source.matchAll(/(?<![\w.$])flag\(/gu)) {
    const line = lineAt(source, match.index);
    const before = source.slice(source.lastIndexOf("\n", match.index) + 1, match.index);
    if (/^\s*(?:\*|\/\/)/u.test(before) || /function\s+$/u.test(before)) continue;
    const args = argumentsAt(source, match.index + match[0].length - 1);
    calls.push({
      line,
      hasLine: !args.trimStart().startsWith("{") || /(?<![\w.$])line\b/u.test(args),
      excused: NO_LINE.test(lines[line - 2] ?? ""),
    });
  }
  return calls;
}

/** Une porte se signale par `flag()` : elle importe la brique et l'appelle. */
export function usesReport(source) {
  return REPORT_IMPORT.test(source) && flagCalls(source).length > 0;
}

/**
 * Le verdict. `gates` : le catalogue ; `sources` : `Map<script, texte>`.
 * Rend `[{ file, line?, message }]`.
 */
export function verdict(gates, sources) {
  const failures = [];
  for (const gate of gates) {
    if (gate.doc === undefined) {
      failures.push({
        file: "lint/lint-backend.json",
        message: `${gate.name} : sans \`doc\` — nommer la doc qui fonde la règle`,
      });
    }
    if (gate.script === undefined) continue;
    const source = sources.get(gate.script) ?? "";
    for (const { line, symbol } of foreignSymbols(source)) {
      failures.push({
        file: gate.script,
        line,
        message: `symbole ${symbol} — ✗ et ✓ seulement (FAIL, OK de lib/report.mjs)`,
      });
    }
    if (!usesReport(source)) {
      failures.push({
        file: gate.script,
        message:
          "ne signale pas par flag() de ./lib/report.mjs : pas d'endroit cliquable ni d'annotation CI",
      });
    }
    for (const call of flagCalls(source)) {
      if (!call.hasLine && !call.excused) {
        failures.push({
          file: gate.script,
          line: call.line,
          message:
            "flag() sans `line` — donner la ligne, ou écrire au-dessus `// sans ligne : <raison>`",
        });
      }
    }
  }
  return failures;
}

/** Les briques partagées (`lib/`) : un seul jeu de symboles, elles aussi. */
function libFailures() {
  const failures = [];
  for (const name of readdirSync(join(HERE, "lib"))) {
    if (!name.endsWith(".mjs")) continue;
    const file = `dev-toolbox/gates/lib/${name}`;
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const { line, symbol } of foreignSymbols(source)) {
      failures.push({ file, line, message: `symbole ${symbol} — ✗ et ✓ seulement` });
    }
  }
  return failures;
}

function main() {
  const gates = JSON.parse(readFileSync(join(ROOT, "lint/lint-backend.json"), "utf8")).gates;
  const sources = new Map();
  for (const gate of gates) {
    if (gate.script !== undefined)
      sources.set(gate.script, readFileSync(join(ROOT, gate.script), "utf8"));
  }
  const failures = [...verdict(gates, sources), ...libFailures()];
  if (failures.length > 0) {
    console.error(
      `\n${FAIL} gate-quality — une porte rouge doit dire où, au même format partout\n`,
    );
    // sans ligne : la ligne vient de la violation, absente pour une entrée du catalogue
    for (const failure of failures) flag(failure);
    process.exit(1);
  }
  console.log(
    `${OK} gate-quality : les ${gates.length} portes disent où, avec une doc, au même format`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
