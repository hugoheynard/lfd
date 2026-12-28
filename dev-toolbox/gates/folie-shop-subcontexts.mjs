#!/usr/bin/env node
/**
 * Gate : **les sous-contextes de la Folie Shop ne s'atteignent que par leur
 * porte** (`documentation/folie-shop/plan-stock.md`, § 2, « La séparation
 * tenue par une porte »).
 *
 * `context-boundaries` et `prisma-model-ownership` raisonnent par bloc, et
 * le catalogue, les achats et le stock sont dans le même bloc : sans cette
 * porte, « aucun ne lit les tables de l'autre » se perdrait au premier
 * raccourci. Sur le modèle de `production-subcontexts`, en plus court : le
 * bloc naît propre, il n'a pas de dette à compter.
 *
 * Ce qu'elle refuse, et ce qu'elle exempte : `lib/block-subcontexts.mjs`,
 * partagée avec `folie-event-subcontexts`.
 *
 * Usage : `pnpm gate folie-shop-subcontexts`.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { SOURCES, blockSubcontexts, judgeBlock } from "./lib/block-subcontexts.mjs";
import { FAIL, OK, flag } from "./lib/report.mjs";

const BLOCK = "folie-shop";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const MAP_FILE = join(HERE, "folie-shop-subcontexts.map.json");

/** Les sous-contextes du bloc ; un dossier hors de cette liste est un problème. */
export const SUBCONTEXTS = Object.freeze(["catalogue", "purchasing", "stock"]);

export const {
  contextOf,
  schemaModels: folieShopModels,
  analyse,
} = blockSubcontexts({
  block: BLOCK,
  schema: "folie_shop",
  subcontexts: SUBCONTEXTS,
});

function main() {
  const { count, problems, failures } = judgeBlock(
    { analyse, schemaModels: folieShopModels },
    { block: BLOCK, mapFile: MAP_FILE },
  );
  if (problems.length > 0 || failures.length > 0) {
    console.error(`\n${FAIL} folie-shop-subcontexts\n`);
    for (const problem of problems) console.error(`  ${problem}`);
    for (const failure of failures)
      flag({ file: `${SOURCES}/${failure.path}`, line: failure.line, message: failure.message });
    console.error("");
    process.exit(1);
  }
  console.log(
    `${OK} folie-shop-subcontexts : ${count} fichiers, aucun sous-contexte n'entre chez un autre à côté de sa porte.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
