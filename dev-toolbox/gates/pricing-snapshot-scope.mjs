#!/usr/bin/env node
/**
 * Gate : **tout devis lit le catalogue en mémoire.**
 *
 * Le calcul d'un prix est le même pour la boutique, le staff et la passation
 * (`OrderComposition`, `OrderLinePricing`…). Ce qui décide d'où vient le
 * catalogue, c'est la porte d'entrée : une requête posée dans
 * `withCatalogueSnapshot` le lit en mémoire, toute autre le relit en base
 * (`documentation/caching-usage/le-catalogue-en-memoire.md`, § 2). La
 * passation et l'écriture d'une modification relisent la base exprès ; un
 * devis, lui, n'a aucune raison de le faire.
 *
 * Un devis qui oublie la portée reste JUSTE — il est seulement plus cher, et
 * aucun test ne rougit. C'est arrivé : quatre devis du staff et de la
 * modification relisaient le catalogue en base (~14 lectures par devis de
 * modification en production) jusqu'au 2026-12-05.
 *
 * ## Ce que la porte refuse
 *
 * Dans `apps/lfd-api/src` (hors tests), un fichier `@QueryHandler` qui
 * injecte une brique de chiffrage ({@link PRICING}) sans appeler
 * `withCatalogueSnapshot(`. Une requête qui passe par une brique qui pose la
 * portée elle-même ({@link CARRIERS}) est en règle ; la porte vérifie alors
 * que la brique la pose bien. Et l'inverse : une écriture (`@CommandHandler`,
 * `@EventsHandler`, `@DurableHandler`) qui pose `withCatalogueSnapshot` est
 * refusée — elle relit la base et refuse un total changé.
 *
 * Usage : `pnpm gate pricing-snapshot-scope`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { FAIL, OK, flag, lineAt } from "./lib/report.mjs";

const SRC = "apps/lfd-api/src";

/** Les briques du chiffrage : une requête qui en injecte une chiffre. */
export const PRICING = [
  "OrderQuoting",
  "OrderComposition",
  "OrderLinePricing",
  "OrderRevising",
  "OrderDrafting",
  "ShopCartQuoting",
  "BillableArticles",
];

/**
 * Les briques qui posent la portée elles-mêmes : une requête qui les injecte
 * est en règle. `file` est vérifié ; `reason` dit pourquoi une brique sans
 * fichier à lire l'est aussi.
 */
export const CARRIERS = {
  StaffOrderEstimation: {
    file: "apps/lfd-api/src/lafoliecoffee/orders/application/services/staff-order-estimation.ts",
  },
  RecognisedShelf: {
    file: "apps/lfd-api/src/lafoliecoffee/catalog/application/recognised-shelf.service.ts",
  },
  OrderChangeQuoter: {
    reason:
      "envoie `QuoteOrderRevisionQuery` par le bus (`contact/infrastructure/bus-order-change.quoter.ts`), dont le handler est tenu par cette porte",
  },
};

/** Les requêtes qui chiffrent hors de la portée, chacune avec sa raison. Vide. */
export const ADMITTED = {};

const SKIPPED = [/\/__tests__\//, /\.spec\.ts$/, /\/platform\/database\/client\//];

/** Les commentaires citent des briques pour les expliquer : on les blanchit. */
function withoutComments(source) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, lead) => lead + blank(m.slice(lead.length)));
}

/** Les types injectés par le constructeur : `private readonly x: Type`. */
export function injected(source) {
  const text = withoutComments(source);
  return [...text.matchAll(/(?:private|protected|public)\s+readonly\s+\w+\s*:\s*(\w+)/g)].map(
    (match) => match[1],
  );
}

/** Les décorateurs d'une écriture : elle relit la base, jamais la mémoire. */
const WRITERS = /@(?:CommandHandler|EventsHandler|DurableHandler)\s*\(/;

/** Le verdict d'un fichier : `null` s'il est en règle, sinon le refus. */
export function verdictOf(source) {
  const text = withoutComments(source);
  const scoped = /\bwithCatalogueSnapshot\s*\(/.test(text);
  if (WRITERS.test(text)) {
    return scoped
      ? "écrit, et pose withCatalogueSnapshot : une écriture relit la base et refuse un total changé"
      : null;
  }
  if (!/@QueryHandler\s*\(/.test(text)) {
    return null;
  }
  const pricing = injected(source).filter((type) => PRICING.includes(type));
  if (pricing.length === 0 || scoped) {
    return null;
  }
  return `chiffre par « ${pricing.join(", ")} » sans withCatalogueSnapshot`;
}

/**
 * La ligne d'un refus : l'appel à `withCatalogueSnapshot` d'une écriture, ou
 * l'injection de la première brique de chiffrage d'une requête.
 */
export function verdictLine(source) {
  const text = withoutComments(source);
  if (WRITERS.test(text)) {
    return lineAt(text, text.search(/\bwithCatalogueSnapshot\s*\(/));
  }
  const match = /(?:private|protected|public)\s+readonly\s+\w+\s*:\s*(\w+)/g;
  for (const found of text.matchAll(match)) {
    if (PRICING.includes(found[1])) return lineAt(text, found.index);
  }
  return lineAt(text, text.search(/@QueryHandler\s*\(/));
}

function sourceFiles(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return entry.endsWith(".ts") && !entry.endsWith(".d.ts") ? [path] : [];
  });
}

/** Les cas témoins, rejoués à chaque exécution : une porte qui ne voit plus rien se tait. */
function selfCheck() {
  const cases = [
    [
      `@QueryHandler(Q) class H { constructor(private readonly quoting: OrderQuoting) {} }`,
      "chiffre par « OrderQuoting » sans withCatalogueSnapshot",
    ],
    [
      `@QueryHandler(Q) class H { constructor(private readonly quoting: OrderQuoting) {}
       execute(q) { return withCatalogueSnapshot(() => this.answer(q)); } }`,
      null,
    ],
    [`@CommandHandler(C) class H { constructor(private readonly r: OrderRevising) {} }`, null],
    [`@QueryHandler(Q) class H { constructor(private readonly e: StaffOrderEstimation) {} }`, null],
    [
      `@CommandHandler(C) class H { execute(c) { return withCatalogueSnapshot(() => this.w(c)); } }`,
      "écrit, et pose withCatalogueSnapshot : une écriture relit la base et refuse un total changé",
    ],
    [
      `@DurableHandler("x") class H { handle(e) { return withCatalogueSnapshot(() => this.w(e)); } }`,
      "écrit, et pose withCatalogueSnapshot : une écriture relit la base et refuse un total changé",
    ],
    [
      `// @QueryHandler(Q)
       class H { constructor(private readonly r: OrderRevising) {} }`,
      null,
    ],
    [
      `@QueryHandler(Q) class H { constructor(private readonly r: OrderRevising) {}
       // withCatalogueSnapshot(() => x)
     }`,
      "chiffre par « OrderRevising » sans withCatalogueSnapshot",
    ],
  ];
  for (const [source, expected] of cases) {
    const got = verdictOf(source);
    if (JSON.stringify(got) !== JSON.stringify(expected)) {
      console.error(
        `\n${FAIL} pricing-snapshot-scope : cas témoin faux\n  ${source}\n  attendu ${JSON.stringify(expected)}, obtenu ${JSON.stringify(got)}\n`,
      );
      process.exit(1);
    }
  }
}

function main() {
  selfCheck();
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const failures = [];
  for (const [name, carrier] of Object.entries(CARRIERS)) {
    if (carrier.file === undefined) {
      continue;
    }
    const text = withoutComments(readFileSync(join(root, carrier.file), "utf8"));
    if (!/\bwithCatalogueSnapshot\s*\(/.test(text)) {
      failures.push({
        file: carrier.file,
        message: `« ${name} » est admise comme porteuse, et ne pose plus la portée`,
      });
    }
  }
  let read = 0;
  let queries = 0;
  for (const file of sourceFiles(join(root, SRC))) {
    const path = relative(root, file);
    if (SKIPPED.some((pattern) => pattern.test(path))) {
      continue;
    }
    read += 1;
    const source = readFileSync(file, "utf8");
    if (/@QueryHandler\s*\(/.test(source)) {
      queries += 1;
    }
    const missing = verdictOf(source);
    if (missing === null || path in ADMITTED) {
      continue;
    }
    failures.push({ file: path, line: verdictLine(source), message: missing });
  }
  for (const path of Object.keys(ADMITTED)) {
    let source = null;
    try {
      source = readFileSync(join(root, path), "utf8");
    } catch {
      failures.push({
        file: path,
        message: "admise, et absente du dépôt : la retirer de la liste",
      });
      continue;
    }
    if (verdictOf(source) === null) {
      failures.push({ file: path, message: "admise, et en règle : la retirer de la liste" });
    }
  }
  if (failures.length > 0) {
    console.error(`\n${FAIL} pricing-snapshot-scope\n`);
    for (const failure of failures) flag(failure);
    console.error(
      "\n  Un devis lit le catalogue en mémoire : envelopper le handler dans\n" +
        "  `withCatalogueSnapshot(() => …)` (`catalog/application/catalogue-snapshot-scope.ts`).\n" +
        "  Une écriture (@CommandHandler, @EventsHandler, @DurableHandler) relit la base :\n" +
        "  elle ne pose jamais la portée.\n",
    );
    process.exit(1);
  }
  console.log(
    `${OK} pricing-snapshot-scope : ${read} fichier(s) lus, ${queries} requête(s) ; toute requête qui chiffre lit le catalogue en mémoire.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
