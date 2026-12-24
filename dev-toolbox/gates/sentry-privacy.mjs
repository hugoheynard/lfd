#!/usr/bin/env node
/**
 * Gate : **Sentry ne s'allume qu'à deux endroits, avec les réglages qui ne laissent
 * rien partir d'une personne** (`documentation/ops/sentry.md`).
 *
 * Sentry collecte par défaut identité, cookies, en-têtes et corps des requêtes. Un
 * second `init`, ou un nom ajouté à une erreur « pour aider à corriger », rouvrirait
 * la fuite sans qu'aucun test ne rougisse.
 *
 * ## Ce que la porte refuse, dans apps/, packages/ et gateway/, hors tests
 *
 * - `Sentry.init(` ailleurs que dans {@link DOORS}, ou là sans `NOTHING_PERSONAL` ;
 * - un import d'un paquet `@sentry/…` dans un fichier hors de {@link ADMITTED} ;
 * - `setUser`, `setContext`, `setExtra(s)`, `captureMessage`, `captureFeedback`, une
 *   relecture de session (`replayIntegration`), et un second argument à
 *   `captureException` : c'est par là qu'une donnée s'ajoute à la main.
 *
 * Que les réglages tiennent leur promesse est prouvé ailleurs :
 * `sentry-leaks.spec.ts` (serveur) et `sentry-privacy.spec.ts` (écrans).
 *
 * Usage : `pnpm gate sentry-privacy`. Tests :
 * `node --test dev-toolbox/__tests__/sentry-privacy.test.mjs`.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag } from "./lib/report.mjs";
import { withoutComments } from "./database-clients.mjs";

const API = "apps/lfd-api/src/platform";
/** Les seuls fichiers qui allument Sentry. */
export const DOORS = [
  `${API}/observability/sentry-instrument.ts`,
  "packages/front-ops/src/sentry.ts",
];
/** Les seuls fichiers qui connaissent Sentry. */
export const ADMITTED = [
  ...DOORS,
  `${API}/observability/sentry-options.ts`,
  `${API}/observability/cache-lookup-reporter.ts`,
  `${API}/observability/work-tracer.ts`,
  `${API}/shared/http/app-error.filter.ts`,
  "packages/front-ops/src/sentry-privacy.ts",
];
/** La porte de l'API prend ses réglages là : c'est ce fichier qui doit les porter. */
const SETTINGS_OF = { [DOORS[0]]: `${API}/observability/sentry-options.ts` };

const IMPORT = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["']@sentry\//g;
const INIT = /\bSentry\.init\s*\(|\binit\s*\(\s*\{[^}]*\bdsn\b/g;
const ADDS_DATA =
  /\b(?:setUser|setContext|setExtras?|captureMessage|captureFeedback|replayIntegration)\s*\(/g;
const EXCEPTION_WITH_CONTEXT = /\bcaptureException\s*\([^()]*(?:\([^()]*\)[^()]*)*,/g;

const lineOf = (source, index) => source.slice(0, index).split("\n").length;
const isTest = (path) => /\/__tests__\/|\.(?:spec|test)\.[mc]?ts$/.test(path);

/** Le verdict, pur : `[{ file, line, message }]`. */
export function verdict(files) {
  const sources = new Map(files.map(({ path, source }) => [path, withoutComments(source)]));
  const failures = [];
  for (const [file, source] of sources) {
    if (isTest(file)) continue;
    const refuse = (pattern, message) => {
      for (const match of source.matchAll(pattern)) {
        failures.push({ file, line: lineOf(source, match.index), message });
      }
    };
    const imports = [...source.matchAll(IMPORT)];
    if (imports.length === 0) continue;
    if (!ADMITTED.includes(file)) {
      refuse(IMPORT, "importe Sentry hors des fichiers qui en répondent");
    }
    if (!DOORS.includes(file)) {
      refuse(INIT, "allume un second Sentry : passer par `provideSentry` ou `sentry-instrument`");
    }
    refuse(
      ADDS_DATA,
      "ajoute une donnée à ce que Sentry reçoit : elle finirait par nommer quelqu'un",
    );
    refuse(EXCEPTION_WITH_CONTEXT, "joint un contexte à une erreur : elle part seule");
  }
  for (const door of DOORS) {
    const settings = SETTINGS_OF[door] ?? door;
    if (!/\bNOTHING_PERSONAL\b/.test(sources.get(settings) ?? "")) {
      failures.push({
        file: settings,
        line: 1,
        message: "Sentry s'allume sans `NOTHING_PERSONAL`, qui coupe ses collectes",
      });
    }
  }
  return failures;
}

function main() {
  const listed = execFileSync(
    "git",
    ["ls-files", "apps/**/*.ts", "packages/**/*.ts", "gateway/**/*.ts"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const files = listed
    .split("\n")
    .filter((path) => path !== "" && existsSync(path))
    .map((path) => ({ path, source: readFileSync(path, "utf8") }));
  const failures = verdict(files);
  if (failures.length > 0) {
    console.error(`\n${FAIL} sentry-privacy\n`);
    for (const failure of failures) flag(failure);
    console.error(`\n  ${failures.length} écart(s). Cf. documentation/ops/sentry.md.\n`);
    process.exit(1);
  }
  console.log(
    `${OK} sentry-privacy : ${files.length} fichier(s) lus, Sentry s'allume à ${DOORS.length} endroits, sans rien d'une personne.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
