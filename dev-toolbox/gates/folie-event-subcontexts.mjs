#!/usr/bin/env node
/**
 * Gate : **les sous-contextes de Folie Event ne s'atteignent que par leur
 * porte** (`documentation/folie-event/plan-e2.md`, § 5 et § 9).
 *
 * Le programme dit ce qui se vend, la billetterie ce qui a été donné. Ils
 * partagent le bloc et le schéma `folie_event`, et aucun ne lit les tables de
 * l'autre : ils se parlent par les lectures nommées que chacun range dans son
 * `channels/` (`OpenSessions`, `PublishedEvents`, `TakenSeats`). La règle et
 * ce qu'elle refuse : `lib/block-subcontexts.mjs`, partagée avec
 * `folie-shop-subcontexts`.
 *
 * Usage : `pnpm gate folie-event-subcontexts`.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { SOURCES, blockSubcontexts, judgeBlock } from "./lib/block-subcontexts.mjs";
import { FAIL, OK, flag } from "./lib/report.mjs";

const BLOCK = "folie-event";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const MAP_FILE = join(HERE, "folie-event-subcontexts.map.json");

/** Les sous-contextes du bloc ; un dossier hors de cette liste est un problème. */
export const SUBCONTEXTS = Object.freeze(["programme", "ticketing"]);

export const {
  contextOf,
  schemaModels: folieEventModels,
  analyse,
} = blockSubcontexts({
  block: BLOCK,
  schema: "folie_event",
  subcontexts: SUBCONTEXTS,
});

function main() {
  const { count, problems, failures } = judgeBlock(
    { analyse, schemaModels: folieEventModels },
    { block: BLOCK, mapFile: MAP_FILE },
  );
  if (problems.length > 0 || failures.length > 0) {
    console.error(`\n${FAIL} folie-event-subcontexts\n`);
    for (const problem of problems) console.error(`  ${problem}`);
    for (const failure of failures)
      flag({ file: `${SOURCES}/${failure.path}`, line: failure.line, message: failure.message });
    console.error("");
    process.exit(1);
  }
  console.log(
    `${OK} folie-event-subcontexts : ${count} fichiers, aucun sous-contexte n'entre chez un autre à côté de sa porte.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
