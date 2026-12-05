#!/usr/bin/env node
/**
 * Gate : chaque suite e2e a sa durée mesurée.
 *
 * Le découpage en shards se fait PAR DURÉE (`dev-toolbox/ci/e2e-shard.mjs`).
 * Une suite absente du fichier tourne quand même — le périmètre vient du
 * disque, jamais du JSON — mais avec un poids par DÉFAUT. Une seule s'oublie
 * sans conséquence ; dix, et l'équilibre qu'on vient de gagner se dissout sans
 * que rien ne rougisse.
 *
 * C'est la classe de dette qui ne fait jamais de bruit : personne ne se lève un
 * matin en décidant de déséquilibrer la CI, elle dérive d'un oubli à la fois.
 * Cette porte compte les oublis à l'entrée.
 *
 * Le remède est une commande : `pnpm tool e2e:durations-from-ci` (depuis un
 * run CI vert), ou la durée locale de la suite ajoutée à la main.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const SUITES_DIR = join("apps", "lfd-api", "test");
const DURATIONS = join(SUITES_DIR, "e2e-durations.json");

const suites = readdirSync(SUITES_DIR)
  .filter((file) => file.endsWith(".e2e-spec.ts"))
  .map((file) => `test/${file}`)
  .sort();

let durations;
let durationsText = "";
try {
  durationsText = readFileSync(DURATIONS, "utf8");
  durations = JSON.parse(durationsText);
} catch (cause) {
  console.error(`\n${FAIL} e2e-durations\n`);
  // sans ligne : le fichier est absent ou ne se lit pas en JSON
  flag({
    file: DURATIONS,
    message: `illisible ou absent — ${cause instanceof Error ? cause.message : ""}`,
  });
  process.exit(1);
}

const missing = suites.filter((suite) => !(suite in durations));
// Une entrée qui ne correspond plus à aucun fichier : la suite a été renommée
// ou supprimée. Sans ménage, le fichier accumule des fantômes qui faussent la
// moyenne servant de poids par défaut.
const ghosts = Object.keys(durations).filter((suite) => !suites.includes(suite));

if (missing.length > 0 || ghosts.length > 0) {
  console.error(`\n${FAIL} e2e-durations — le fichier des durées ne colle plus aux suites\n`);
  for (const suite of missing) {
    // sans ligne : la suite entière manque au fichier des durées
    flag({ file: join("apps", "lfd-api", suite), message: "nouvelle, jamais mesurée" });
  }
  for (const suite of ghosts) {
    flag({
      file: DURATIONS,
      line: lineAt(durationsText, durationsText.indexOf(JSON.stringify(suite))),
      message: `${suite} mesurée, mais le fichier n'existe plus`,
    });
  }
  console.error("\n  pnpm tool e2e:durations-from-ci   (depuis le dernier run CI vert de dev)\n");
  process.exit(1);
}

console.log(`${OK} e2e-durations : les ${String(suites.length)} suites ont leur durée`);
