#!/usr/bin/env node
/**
 * Porte : **une recherche passe par le moteur commun**
 * (`packages/contracts/shared/src/text-search.ts`), côté écrans comme côté API.
 *
 * Demandée par Hugo le 2026-12-31 : une barre de recherche ignore la casse et les
 * accents, et tolère une faute de frappe. Écrite à la main, elle en oublie une
 * moitié : la liste des produits ignorait la casse, pas les accents, et une image
 * étiquetée « Éclair » ne se trouvait pas en tapant « eclair ».
 *
 * Trois écritures sont refusées hors du moteur :
 *
 * 1. `.normalize("NFD")` : replier les accents soi-même ;
 * 2. `.toLowerCase().includes(…)` : comparer sans casse, accents oubliés ;
 * 3. `contains … mode: "insensitive"` et `ILIKE ${…}` : la même chose en base.
 *
 * - `NOT_A_SEARCH` : replie un texte pour autre chose qu'une recherche (une
 *   référence, un nom de fichier, un doublon), avec sa raison.
 * - `tolerant-search-debt.json` : les recherches d'avant la porte, comptées par
 *   fichier. Elle ne peut que décroître.
 *
 * ⚠️ Ce qu'elle ne voit pas : un `includes` sans aucun repli, et un `strpos` écrit
 * en SQL. Elle ne juge pas non plus qu'une recherche exacte (un numéro, une
 * adresse e-mail) devrait être tolérante : celle-là n'emploie aucune de ces formes.
 *
 * Usage : `pnpm gate tolerant-search` ;
 * `node dev-toolbox/gates/tolerant-search.mjs --write-debt` réécrit la dette à la
 * baisse, jamais à la hausse.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const DEBT_FILE = "dev-toolbox/gates/tolerant-search-debt.json";
const SKIP_DIRS = new Set(["node_modules", "dist", "coverage", "__tests__", ".angular"]);
/** Le client Prisma généré : personne ne l'écrit. */
const GENERATED = "apps/lfd-api/src/platform/database/client/";

/** Le moteur : le seul à replier un texte pour le chercher. */
export const ENGINE = "packages/contracts/shared/src/text-search.ts";

const API = "apps/lfd-api/src/";
const OFFICE = "apps/lfd-backoffice-frontend/src/app/";

/** Replient un texte pour autre chose qu'une recherche : le fichier, et pourquoi. */
export const NOT_A_SEARCH = {
  [`${API}folie-event/programme/event/domain/value-objects/event-slug.ts`]: "adresse d'une page",
  [`${API}pim/catalogue/shared/domain/value-objects/localized-text.ts`]: "adresse d'une page",
  [`${API}pim/catalogue/product/domain/value-objects/sku.value-object.ts`]: "référence",
  [`${API}delivery/domain/services/address-key.ts`]: "clé d'une adresse",
  [`${API}lafoliecoffee/accounting/domain/value-objects/ledger-code.ts`]: "code comptable",
  [`${API}lafoliecoffee/accounting/domain/services/sepa-mandate-pdf.ts`]: "nom de fichier",
  [`${API}lafoliecoffee/accounting/domain/services/sepa-text.ts`]: "alphabet SEPA",
  [`${API}lafoliecoffee/accounting/domain/services/invoice-archive.ts`]: "nom de fichier",
  [`${API}lafoliecoffee/payments/application/customer-mandate-support.ts`]: "nom de fichier",
  [`${API}lafoliecoffee/payments/domain/value-objects/debtor-account.ts`]: "égalité de titulaires",
  [`${API}lafoliecoffee/orders/domain/services/order-summary-paper.ts`]: "nom de fichier",
  [`${API}lafoliecoffee/pricing/domain/price-grid-csv.ts`]: "nom de fichier",
  [`${API}lafoliecoffee/bundles/domain/value-objects/bundle-key.ts`]: "clé d'une formule",
  [`${API}folie-shop/catalogue/shared/domain/text-key.ts`]: "refus des doublons",
  [`${API}folie-shop/catalogue/product/domain/services/sku.ts`]: "référence",
  [`${OFFICE}comptabilite/entites-juridiques/detail/account-bank-export-card/account-bank-names.ts`]:
    "égalité de deux noms",
  [`${OFFICE}admin/roles/role-editor/role-editor-page.ts`]: "clé d'un rôle",
  [`${OFFICE}pim/data/sku.ts`]: "référence",
  [`${OFFICE}fiche-client/tarifs/catalogue-csv.ts`]: "nom de fichier",
  [`${OFFICE}fiche-client/tarifs/mercuriale-csv.ts`]: "nom de fichier",
  // La recherche y passe par le moteur ; le repli ne sert qu'à SURLIGNER ce qui
  // est écrit, caractère par caractère, ce que le moteur ne dit pas.
  [`${OFFICE}admin/roles/grants-grid/grant-search.ts`]: "surlignage",
  [`${OFFICE}commandes/rattrapages/delivered-review-wording.ts`]: "surlignage",
  // La requête trouve ce qui est écrit tel quel ; les accents et les fautes y
  // entrent par les clients que rend `order-search-names.ts`, avec le moteur.
  [`${API}lafoliecoffee/orders/infrastructure/prisma-admin-order-list.reader.ts`]:
    "complétée par le moteur",
  "packages/storefront-layout/src/template-name.ts": "refus des doublons",
  "packages/contracts/shared/src/document-file-name.ts": "nom de fichier",
  "packages/storage/src/sanitise-file-name.ts": "nom de fichier",
};

const PATTERNS = [
  { pattern: /\.normalize\(\s*["']NFK?D["']\s*\)/gu, what: "replie les accents à la main" },
  {
    pattern: /\.toLo(?:werCase|caleLowerCase)\([^()]*\)\s*\.includes\(/gu,
    what: "compare sans casse, accents oubliés",
  },
  {
    pattern: /contains\s*:[^{}]{0,80}mode\s*:\s*["']insensitive["']/gu,
    what: "cherche en base sans accents ni tolérance",
  },
  { pattern: /\bILIKE\s+\$\{/gu, what: "cherche en base sans accents ni tolérance" },
];

/** Les commentaires effacés, sauts de ligne gardés : la prose ne cherche rien. */
export function withoutComments(source) {
  const blank = (text) => text.replace(/[^\n]/gu, " ");
  return source.replace(/\/\*[\s\S]*?\*\//gu, blank).replace(/(^|\s)\/\/.*$/gmu, blank);
}

/** Les recherches écrites à la main d'une source : `[{ line, what }]`. */
export function handmadeSearches(source) {
  const code = withoutComments(source);
  return PATTERNS.flatMap(({ pattern, what }) =>
    [...code.matchAll(pattern)].map((match) => ({ line: lineAt(code, match.index), what })),
  ).sort((left, right) => left.line - right.line);
}

/**
 * Confronte les trouvailles à la dette : `found` et `debt` par fichier.
 *
 * @returns `over` : fichiers au-delà de leur dette ; `under` : dette à baisser.
 */
export function compareToDebt(found, debt) {
  const files = new Set([...Object.keys(found), ...Object.keys(debt)]);
  const over = [];
  const under = [];
  for (const file of [...files].sort()) {
    const count = found[file]?.length ?? 0;
    const admitted = debt[file] ?? 0;
    if (count > admitted) over.push({ file, count, admitted });
    if (count < admitted) under.push({ file, count, admitted });
  }
  return { over, under };
}

function sourcesUnder(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourcesUnder(path);
    return /\.ts$/u.test(entry.name) && !/\.(spec|test|d)\.ts$/u.test(entry.name) ? [path] : [];
  });
}

function scannedFiles() {
  const apps = readdirSync(join(ROOT, "apps"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => sourcesUnder(join(ROOT, "apps", entry.name, "src")));
  return [...apps, ...sourcesUnder(join(ROOT, "packages"))]
    .map((path) => relative(ROOT, path))
    .filter((file) => file !== ENGINE && !file.startsWith(GENERATED));
}

function main() {
  const found = {};
  const uselessExceptions = new Set(Object.keys(NOT_A_SEARCH));
  const files = scannedFiles();
  for (const file of files) {
    const searches = handmadeSearches(readFileSync(join(ROOT, file), "utf8"));
    if (searches.length === 0) continue;
    if (file in NOT_A_SEARCH) uselessExceptions.delete(file);
    else found[file] = searches;
  }

  const debtPath = join(ROOT, DEBT_FILE);
  const debt = JSON.parse(readFileSync(debtPath, "utf8"));
  const { over, under } = compareToDebt(found, debt.files);

  if (process.argv.includes("--write-debt")) {
    const kept = Object.entries(debt.files)
      .map(([file, admitted]) => [file, Math.min(admitted, found[file]?.length ?? 0)])
      .filter(([, count]) => count > 0);
    writeFileSync(
      debtPath,
      `${JSON.stringify({ ...debt, files: Object.fromEntries(kept) }, null, 2)}\n`,
    );
    console.log(`${OK} tolerant-search : dette réécrite à la baisse.`);
    return;
  }

  if (over.length + under.length + uselessExceptions.size > 0) {
    console.error(`\n${FAIL} tolerant-search\n`);
    for (const { file, count, admitted } of over) {
      for (const { line, what } of found[file]) {
        flag({ file, line, message: `${what} (${count} trouvée(s), ${admitted} admise(s))` });
      }
    }
    for (const { file, count, admitted } of under) {
      // sans ligne : c'est la dette inscrite qui est trop haute, pas une ligne fautive
      flag({ file, message: `dette à baisser : ${admitted} inscrite(s), ${count} trouvée(s)` });
    }
    for (const file of uselessExceptions) {
      // sans ligne : l'exception ne correspond plus à rien dans le fichier
      flag({ file, message: "exception devenue inutile : la retirer de NOT_A_SEARCH" });
    }
    console.error(
      "\n  Une recherche filtre par `searchBy` de `@lfd/contracts/text-search`,\n" +
        "  ou `searchProducts` de `@lfd/b2b-ui/search` pour des articles. En base, résoudre\n" +
        "  d'abord les textes qui répondent, puis filtrer : `label-candidates.ts` montre comment.\n" +
        "  Ce n'est pas une recherche ? L'inscrire dans NOT_A_SEARCH, avec sa raison.\n" +
        "  Dette à baisser : `node dev-toolbox/gates/tolerant-search.mjs --write-debt`.\n",
    );
    process.exit(1);
  }
  const owed = Object.values(debt.files).reduce((sum, count) => sum + count, 0);
  console.log(
    `${OK} tolerant-search : ${files.length} fichiers lus, aucune recherche neuve écrite à la main — ` +
      `dette : ${owed} dans ${Object.keys(debt.files).length} fichiers.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
