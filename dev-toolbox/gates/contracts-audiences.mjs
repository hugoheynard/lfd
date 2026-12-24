#!/usr/bin/env node
/**
 * Gate : **chaque contrat s'importe du paquet de son audience**
 * (`documentation/ci-cd/plan-decoupage-contracts.md`, décidé par Hugo le
 * 2026-12-06).
 *
 * `@lfd/contracts` se coupe en trois : `@lfd/contracts` (ce que les deux fronts
 * lisent), `@lfd/shop-contracts` (la boutique seule), `@lfd/backoffice-contracts`
 * (l'équipe seule). La répartition est mesurée au compilateur
 * (`dev-toolbox/contracts-split/audiences.json`).
 *
 * ## Ce qui est refusé sans exception
 *
 * - la boutique (et ce qu'elle seule embarque) qui importe un contrat de
 *   l'équipe, ou le back-office qui importe un contrat de la boutique — par
 *   quelque chemin que ce soit ;
 * - `b2b-ui` et `catalog-ui`, embarqués par LES DEUX fronts, qui importent
 *   autre chose que `@lfd/contracts`.
 *
 * ## Ce qui est compté, en baisse seulement
 *
 * Un nom de `shop` ou de `backoffice` importé de `@lfd/contracts` : depuis que
 * chaque fichier vit dans le paquet de son audience, l'import ne compile plus,
 * et la dette (`contracts-audiences-debt.json`) est vide. Elle reste lue pour
 * qu'un écart futur se compte au lieu de passer.
 *
 * La porte vérifie aussi que `audiences.json` dit encore la mesure, et
 * qu'aucun fichier n'est rangé dans le paquet d'une autre audience : un nouvel
 * import qui change une audience se voit à l'écriture, et dit où déménager.
 *
 * Lecture syntaxique (pas de vérificateur de types) : un import nomme ses noms,
 * et la répartition dit à qui chacun appartient.
 *
 * Usage : `pnpm gate contracts-audiences`. Tests :
 * `node --test dev-toolbox/__tests__/contracts-audiences-gate.test.mjs`.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

import { FAIL, OK, flag } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const DEBT_FILE = "dev-toolbox/gates/contracts-audiences-debt.json";

/** Le paquet de chaque audience. */
export const PACKAGE_OF = {
  shared: "@lfd/contracts",
  shop: "@lfd/shop-contracts",
  backoffice: "@lfd/backoffice-contracts",
};

/** Qui lit quoi : l'audience des lecteurs, par dossier. */
export const READERS = [
  { dir: "apps/lfc-ecommerce-frontend/src", audience: "shop" },
  { dir: "apps/lfc-ecommerce-frontend/preview", audience: "shop" },
  { dir: "packages/storefront-layout/src", audience: "shop" },
  { dir: "apps/lfd-backoffice-frontend/src", audience: "backoffice" },
  { dir: "apps/folie-event-public-frontend/src", audience: "folie-event" },
  { dir: "apps/folie-event-door/src", audience: "folie-event" },
  { dir: "packages/b2b-ui/src", audience: "shared" },
  { dir: "packages/catalog-ui/src", audience: "shared" },
  { dir: "packages/seating-ui/src", audience: "backoffice" },
  { dir: "apps/lfd-api/src", audience: "api" },
  { dir: "apps/lfd-api/test", audience: "api" },
];

/** Le paquet visé par un spécificateur d'import, ou `null` s'il n'est pas un paquet de contrats. */
export function packageOf(specifier) {
  for (const name of Object.values(PACKAGE_OF)) {
    if (specifier === name || specifier.startsWith(`${name}/`)) return name;
  }
  return null;
}

/**
 * Les fautes d'un fichier : `{ line, name, message, counted }`. `counted` :
 * dette admise (un nom pris au mauvais paquet, encore résolu) ; sinon refus.
 *
 * @param {string} text le source
 * @param {"shop" | "backoffice" | "shared" | "folie-event" | "api"} readerAudience
 * @param {Map<string, string>} audienceOfName nom → audience de son contrat
 */
export function faultsIn(text, readerAudience, audienceOfName) {
  const source = ts.createSourceFile("x.ts", text, ts.ScriptTarget.ES2022, true);
  const faults = [];
  const forbidden = {
    shop: new Set(["backoffice"]),
    backoffice: new Set(["shop"]),
    shared: new Set(["shop", "backoffice"]),
    // Ses contrats vivent dans `@lfd/folie-event-contracts`, hors du découpage.
    "folie-event": new Set(["shop", "backoffice"]),
    api: new Set(),
  }[readerAudience];
  for (const statement of source.statements) {
    const isImport = ts.isImportDeclaration(statement);
    const isExport = ts.isExportDeclaration(statement);
    if (!(isImport || isExport) || !statement.moduleSpecifier) continue;
    const specifier = statement.moduleSpecifier.text;
    const target = packageOf(specifier);
    if (target === null) continue;
    const line = source.getLineAndCharacterOfPosition(statement.getStart()).line + 1;
    const targetAudience = Object.keys(PACKAGE_OF).find((a) => PACKAGE_OF[a] === target);
    if (forbidden.has(targetAudience)) {
      faults.push({
        line,
        name: specifier,
        counted: false,
        message: `importe ${target} — hors de l'audience « ${readerAudience} »`,
      });
      continue;
    }
    const clause = isImport ? statement.importClause?.namedBindings : statement.exportClause;
    const names =
      clause && (ts.isNamedImports(clause) || ts.isNamedExports(clause))
        ? clause.elements.map((e) => (e.propertyName ?? e.name).text)
        : [];
    for (const name of names) {
      const audience = audienceOfName.get(name);
      if (audience === undefined || audience === targetAudience) continue;
      if (forbidden.has(audience)) {
        faults.push({
          line,
          name,
          counted: false,
          message: `${name} est un contrat « ${audience} » — hors de l'audience « ${readerAudience} »`,
        });
      } else if (target === PACKAGE_OF.shared) {
        faults.push({
          line,
          name,
          counted: true,
          message: `${name} s'importe de ${PACKAGE_OF[audience]}`,
        });
      }
    }
    // Un sous-chemin de `@lfd/contracts` qui appartient à une audience : tout le chemin déménage.
    const sub = specifier.slice(target.length + 1);
    if (sub && target === PACKAGE_OF.shared) {
      const audience = audienceOfName.get(`./${sub}`);
      if (audience && audience !== "shared") {
        faults.push({
          line,
          name: specifier,
          counted: !forbidden.has(audience),
          message: `${specifier} s'importe de ${PACKAGE_OF[audience]}/${sub}`,
        });
      }
    }
  }
  return faults;
}

/** Nom (ou sous-chemin `./x`) → audience, lu dans les barils générés. */
function audienceMap() {
  const map = new Map();
  for (const audience of ["shop", "backoffice"]) {
    const dir = join(ROOT, "packages/contracts", audience);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    for (const subpath of Object.keys(pkg.exports)) if (subpath !== ".") map.set(subpath, audience);
    const index = ts.createSourceFile(
      "i.ts",
      readFileSync(join(dir, "src/index.ts"), "utf8"),
      ts.ScriptTarget.ES2022,
      true,
    );
    for (const statement of index.statements) {
      if (
        ts.isExportDeclaration(statement) &&
        statement.exportClause &&
        ts.isNamedExports(statement.exportClause)
      ) {
        for (const element of statement.exportClause.elements) map.set(element.name.text, audience);
      }
    }
  }
  return map;
}

/** Le verdict contre la dette : `over` (fichiers en hausse), `stale` (dette trop haute). */
export function verdict(counts, debt) {
  const over = Object.keys(counts)
    .filter((f) => counts[f] > (debt[f] ?? 0))
    .sort();
  const stale = Object.keys(debt)
    .filter((f) => (counts[f] ?? 0) < debt[f])
    .sort();
  return { over, stale };
}

/** La répartition écrite dit-elle encore la mesure, chaque fichier dans son paquet ? Les messages d'écart. */
function staleDerivations() {
  const stale = [];
  for (const [script, message] of [
    [
      "dev-toolbox/contracts-split/audiences.mjs",
      "audiences.json ne dit plus la mesure, ou un fichier est dans le paquet d'une autre audience — node dev-toolbox/contracts-split/audiences.mjs (il dit lequel)",
    ],
  ]) {
    try {
      execFileSync(process.execPath, [join(ROOT, script), "--check"], {
        cwd: ROOT,
        stdio: "ignore",
      });
    } catch {
      stale.push({ file: script, message });
    }
  }
  return stale;
}

function main(argv) {
  const derivations = argv.includes("--write-debt") ? [] : staleDerivations();
  const names = audienceMap();
  const refused = [];
  const counted = [];
  for (const { dir, audience } of READERS) {
    const files = execFileSync("git", ["ls-files", "--", dir], {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .split("\n")
      .filter((f) => /\.tsx?$/u.test(f));
    for (const file of files) {
      for (const fault of faultsIn(readFileSync(join(ROOT, file), "utf8"), audience, names)) {
        (fault.counted ? counted : refused).push({ file, ...fault });
      }
    }
  }
  const counts = {};
  for (const f of counted) counts[f.file] = (counts[f.file] ?? 0) + 1;
  const debtPath = join(ROOT, DEBT_FILE);
  const debt = JSON.parse(readFileSync(debtPath, "utf8")).files;
  if (argv.includes("--write-debt")) {
    const lowered = Object.fromEntries(
      Object.entries(debt)
        .map(([file, admitted]) => [file, Math.min(admitted, counts[file] ?? 0)])
        .filter(([, n]) => n > 0),
    );
    writeFileSync(
      debtPath,
      JSON.stringify(
        {
          $comment:
            "Les noms de contrat encore importés de @lfd/contracts au lieu du paquet de leur audience, par fichier (pnpm gate contracts-audiences). Une dette qui ne peut que décroître, nulle avant le lot D5 : `node dev-toolbox/gates/contracts-audiences.mjs --write-debt` la réécrit à la baisse.",
          files: lowered,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(`${OK} contracts-audiences : dette réécrite à la baisse`);
    return 0;
  }
  const { over, stale } = verdict(counts, debt);
  if (derivations.length === 0 && refused.length === 0 && over.length === 0 && stale.length === 0) {
    const total = Object.values(debt).reduce((a, b) => a + b, 0);
    console.log(
      `${OK} contracts-audiences : chaque front n'importe que son audience ; dette ${total} noms dans ${Object.keys(debt).length} fichiers`,
    );
    return 0;
  }
  console.error(`\n${FAIL} contracts-audiences\n`);
  // sans ligne : une dérivation périmée concerne le fichier généré entier.
  for (const f of derivations) flag(f);
  for (const f of refused) flag(f);
  for (const f of counted.filter((x) => over.includes(x.file))) flag(f);
  for (const file of stale) {
    // sans ligne : une dette trop haute concerne le fichier entier, pas un import.
    flag({
      file,
      message: `dette ${debt[file]}, mesuré ${counts[file] ?? 0} — baisser : node dev-toolbox/gates/contracts-audiences.mjs --write-debt`,
    });
  }
  return 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
