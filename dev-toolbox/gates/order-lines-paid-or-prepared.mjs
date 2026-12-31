#!/usr/bin/env node
/**
 * Gate : **toute lecture des lignes d'une commande dit si elle veut le payé ou le préparé**
 * (`documentation/promotions/plan-une-seule-bouteille.md`, U3).
 *
 * Le cadeau d'une commande est dans `order_gifts`, à part d'`order_lines` : un calcul
 * d'argent ne peut pas le rencontrer. Le revers : une lecture qui PRÉPARE la commande
 * (atelier, colisage, retrait, livraison, manque) et qui ne lit que les lignes perd le
 * cadeau, sans erreur. La porte compare donc, fichier par fichier, les lectures des
 * lignes et celles du cadeau :
 *
 * - **préparé** — chaque lecture des lignes a sa lecture du cadeau
 *   (`gift: PREPARED_GIFT_SELECT` et `preparedLinesOf`, `preparedLinesByOrder`) :
 *   rien à inscrire ;
 * - **payé** ({@link PAID}) — la lecture ne veut que ce que le client paie ou a commandé :
 *   inscrite avec le nombre de ses lectures et sa raison ;
 * - **une autre table** ({@link OTHER_TABLES}) — un fichier, ou un dossier, dont la
 *   relation `lines` n'est pas celle d'une commande (un lot de prélèvement, un réassort) :
 *   inscrit avec sa table. Une lecture directe d'`order_lines` y reste vue.
 *
 * Le nombre est tenu : une lecture de plus dans un fichier déjà inscrit échoue aussi, et
 * une entrée qui ne sert plus se retire.
 *
 * Ce qu'elle voit : `orderLine.<lecture>(`, `FROM|JOIN order_lines`, et, dans
 * `lafoliecoffee/`, une relation `lines` lue par Prisma. Ce qu'elle ne voit pas, et c'est
 * dit : un `lines: true` nu, qui est ici la colonne JSON d'un manque ou d'un reliquat ; un
 * `select` bâti par une clé calculée ; un cadeau lu et jamais ajouté — les e2e
 * `order-gifts-*` le tiennent. Les autres blocs ne lisent pas les commandes :
 * `prisma-model-ownership` le tient.
 * Usage : `pnpm gate order-lines-paid-or-prepared` (branché dans `lint:gates`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { flag, lineAt } from "./lib/report.mjs";

const SRC = "apps/lfd-api/src/";
const SKIP_DIRS = new Set(["node_modules", "dist", "coverage", ".turbo", "__tests__", "client"]);
/** Là où une relation `lines` peut être celle d'une commande. */
const RELATION_ROOT = "lafoliecoffee/";

/** Les lectures du PAYÉ, chacune avec sa raison (relevé le 2026-12-25). */
export const PAID = {
  "dev/scenario/purge/commerce.purge.ts": {
    reads: 1,
    reason: "compte les lignes que la purge va supprimer ; `order_gifts` part avec sa commande",
  },
  "lafoliecoffee/alerts/infrastructure/prisma-evaluated-order.reader.ts": {
    reads: 1,
    reason: "ce que le client a commandé, comparé à ses habitudes",
  },
  "lafoliecoffee/alerts/infrastructure/prisma-order-history.reader.ts": {
    reads: 2,
    reason: "les quantités habituelles et les articles déjà commandés par le client",
  },
  "lafoliecoffee/alerts/infrastructure/prisma-product-norm.store.ts": {
    reads: 1,
    reason: "la quantité habituelle d'un article commandé",
  },
  "lafoliecoffee/growth/infrastructure/made-to-order-lines.sql.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-basket.reader.ts": {
    reads: 2,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-dormant-products.reader.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-product-clients.reader.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-product-companions.reader.ts": {
    reads: 2,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-product-sales-trend.reader.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-product-sales.reader.ts": {
    reads: 3,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-product-trend.reader.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/growth/infrastructure/prisma-product.finder.ts": {
    reads: 1,
    reason: "retrouver un article vendu par son nom, pour ouvrir ses ventes",
  },
  "lafoliecoffee/growth/infrastructure/product-trend-name.sql.ts": {
    reads: 1,
    reason: "le nom d'un article vendu, pour l'en-tête de ses ventes",
  },
  "lafoliecoffee/orders/infrastructure/order-discount-backfill.rows.ts": {
    reads: 2,
    reason:
      "les remises d'une commande : elles ne portent que sur le payé (la seconde lecture est celle de ses bons)",
  },
  "lafoliecoffee/orders/infrastructure/order-money-columns.ts": {
    reads: 1,
    reason: "les lignes qu'une remise de panier couvre",
  },
  "lafoliecoffee/orders/infrastructure/prisma-audience-order.reader.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/orders/infrastructure/prisma-co-purchase.reader.ts": {
    reads: 2,
    reason: "ce que les clients achètent ensemble : un cadeau n'est pas choisi",
  },
  "lafoliecoffee/orders/infrastructure/prisma-company-direct-orders.reader.ts": {
    reads: 1,
    reason: "ce que la société a commandé elle-même, face à ses commandes planifiées",
  },
  "lafoliecoffee/orders/infrastructure/prisma-company-order-summary.reader.ts": {
    reads: 1,
    reason: "le récapitulatif additionne ce que la société paie",
  },
  "lafoliecoffee/orders/infrastructure/prisma-customer-sku.reader.ts": {
    reads: 1,
    reason: "les articles que la société commande, au prix qu'elle paie",
  },
  "lafoliecoffee/orders/infrastructure/prisma-particular-past-orders.reader.ts": {
    reads: 1,
    reason: "les lignes à reprendre à la saisie : un cadeau repris deviendrait un achat",
  },
  "lafoliecoffee/orders/infrastructure/prisma-order-basket-discounts.reader.ts": {
    reads: 1,
    reason: "les lignes qu'une remise de panier couvre",
  },
  "lafoliecoffee/orders/infrastructure/prisma-order-line-price-limits.reader.ts": {
    reads: 1,
    reason: "la limite de prix figée d'une ligne chiffrée",
  },
  "lafoliecoffee/orders/infrastructure/prisma-priced-decisions.reader.ts": {
    reads: 1,
    reason: "une décision de prix a-t-elle servi ? un cadeau n'a pas de prix",
  },
  "lafoliecoffee/orders/infrastructure/prisma-purchase-history.reader.ts": {
    reads: 1,
    reason: "les achats habituels d'une société",
  },
  "lafoliecoffee/orders/infrastructure/prisma-shortfall-decision.repository.ts": {
    reads: 1,
    reason:
      "les lignes qu'une remise de panier couvre ; le manque, lui, est signalé en quantités préparées",
  },
  "lafoliecoffee/orders/infrastructure/prisma-suggested-sku-sales.reader.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
  "lafoliecoffee/orders/infrastructure/sales-export.rows.ts": {
    reads: 1,
    reason:
      "l'export des ventes ; son format est lu au poste de la direction (`documentation/commandes/export/`)",
  },
  "lafoliecoffee/orders/supplement/infrastructure/prisma-gesture-supplements.reader.ts": {
    reads: 1,
    reason: "un complément de geste commercial ne porte que des articles payés",
  },
  "lafoliecoffee/orders/supplement/infrastructure/prisma-movable-gesture-orders.reader.ts": {
    reads: 1,
    reason: "un complément de geste commercial ne porte que des articles payés",
  },
  "lafoliecoffee/pricing/infrastructure/prisma-customer-volume.reader.ts": {
    reads: 1,
    reason: "les volumes qui ouvrent un palier : une pièce offerte n'en approche aucun",
  },
  "lafoliecoffee/pricing/infrastructure/prisma-sku-volume.reader.ts": {
    reads: 1,
    reason: "une vente : un cadeau n'est pas vendu, et une ligne marquée d'avant est écartée",
  },
};

/** Une relation `lines` d'une autre table que les commandes (relevé le 2026-12-25). */
export const OTHER_TABLES = {
  "lafoliecoffee/accounting/infrastructure/prisma-account-bank-export.repository.ts":
    "les lignes d'un export de comptes bancaires",
  "lafoliecoffee/accounting/infrastructure/prisma-account-bank-exports.reader.ts":
    "les lignes d'un export de comptes bancaires",
  "lafoliecoffee/accounting/infrastructure/prisma-closure-batches.reader.ts":
    "les lignes d'un lot de prélèvement",
  "lafoliecoffee/accounting/infrastructure/prisma-collection-batch.reader.ts":
    "les lignes d'un lot de prélèvement",
  "lafoliecoffee/accounting/infrastructure/prisma-collection-batch.repository.ts":
    "les lignes d'un lot de prélèvement",
  "lafoliecoffee/accounting/infrastructure/prisma-mandate-bank-export.repository.ts":
    "les lignes d'un export de mandats",
  "lafoliecoffee/accounting/infrastructure/prisma-mandate-bank-exports.reader.ts":
    "les lignes d'un export de mandats",
  "lafoliecoffee/in-house-recaps/infrastructure/":
    "les lignes d'un récapitulatif interne et des bons remis",
  "lafoliecoffee/resupply/": "les lignes d'un réassort et de sa réception",
};

const MODEL_READ =
  /\borderLine\s*\.\s*(?:findMany|findFirst|findUnique|findFirstOrThrow|findUniqueOrThrow|count|aggregate|groupBy)\s*\(/g;
const SQL_READ = /\b(?:FROM|JOIN)\s+(?:"?public"?\.)?"?order_lines\b/gi;
/** Une relation lue : un `select` de Prisma, ou sa constante — jamais une écriture (`create`). */
const RELATION_READ =
  /(?<![\w.])(?:lines\s*:\s*(?:[A-Z][A-Z0-9_]{2,}\b|\{\s*(?:\.\.\.|(?:select|include|where|orderBy|some|every|none)\s*:))|include\s*:\s*\{\s*lines\s*:\s*true\b)/g;

const GIFT_READS = [
  /\borderGift\s*\.\s*(?:findMany|findFirst|findUnique|findFirstOrThrow|findUniqueOrThrow|count|aggregate|groupBy)\s*\(/g,
  /\b(?:FROM|JOIN)\s+(?:"?public"?\.)?"?order_gifts\b/gi,
  /(?<![\w.])gift\s*:\s*(?:true\b|[A-Z][A-Z0-9_]{2,}\b|\{\s*(?:\.\.\.|(?:select|include|where)\s*:))/g,
];

/** Les commentaires racontent les lectures pour les expliquer : on les blanchit. */
export function withoutComments(source) {
  const blank = (text) => text.replace(/[^\n]/g, " ");
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])\/\/[^\n]*/g, (text, lead) => lead + blank(text.slice(lead.length)));
}

const indexesOf = (code, pattern) => [...code.matchAll(pattern)].map((match) => match.index);

/** Où ce fichier lit des lignes, dans l'ordre, et combien de fois il lit le cadeau. */
export function readsOf(source, { relations }) {
  const code = withoutComments(source);
  const lines = [
    ...indexesOf(code, MODEL_READ),
    ...indexesOf(code, SQL_READ),
    ...(relations ? indexesOf(code, RELATION_READ) : []),
  ]
    .sort((a, b) => a - b)
    .map((index) => lineAt(code, index));
  const gifts = GIFT_READS.reduce((sum, pattern) => sum + indexesOf(code, pattern).length, 0);
  return { lines, gifts };
}

/**
 * Le verdict sur des fichiers `{ path, source }` (chemins relatifs à `apps/lfd-api/src/`).
 * Les listes sont en paramètre pour les tests.
 */
export function verdict(files, { paid = PAID, otherTables = OTHER_TABLES } = {}) {
  const failures = [];
  const fail = (file, line, message) => failures.push({ file, line, message });
  const others = Object.keys(otherTables);
  const usedOthers = new Set();
  const alone = new Map();
  for (const { path, source } of files) {
    const other = others.find((key) => (key.endsWith("/") ? path.startsWith(key) : path === key));
    const inCommerce = path.startsWith(RELATION_ROOT);
    if (other !== undefined && readsOf(source, { relations: true }).lines.length > 0) {
      usedOthers.add(other);
    }
    const { lines, gifts } = readsOf(source, { relations: inCommerce && other === undefined });
    if (lines.length === 0) {
      continue;
    }
    const without = Math.max(lines.length - gifts, 0);
    alone.set(path, without);
    const admitted = paid[path]?.reads ?? 0;
    if (without > admitted) {
      fail(
        path,
        lines.at(-1),
        admitted === 0
          ? "lit les lignes d'une commande sans son cadeau : payé ou préparé ?"
          : `lit les lignes ${String(without)} fois sans le cadeau, inscrit pour ${String(admitted)}`,
      );
    }
  }
  for (const [path, { reads, reason }] of Object.entries(paid)) {
    const without = alone.get(path) ?? 0;
    if (without < reads) {
      fail(
        path,
        undefined,
        `inscrit au payé pour ${String(reads)} lecture(s), il en a ${String(without)} : corriger ou retirer l'entrée`,
      );
    }
    if ((reason ?? "").trim() === "") {
      fail(path, undefined, "inscrit au payé sans raison");
    }
  }
  for (const other of others.filter((key) => !usedOthers.has(key))) {
    fail(other, undefined, "inscrit pour une autre table, mais n'y lit rien : le retirer");
  }
  const prepared = [...alone.values()].filter((without) => without === 0).length;
  return { failures, prepared };
}

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        yield* sources(join(dir, entry.name));
      }
    } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".spec.ts")) {
      yield join(dir, entry.name);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(process.cwd(), SRC);
  const files = [...sources(root)].map((full) => ({
    path: relative(root, full),
    source: readFileSync(full, "utf8"),
  }));
  const { failures, prepared } = verdict(files);
  if (failures.length > 0) {
    console.error("\n✗ order-lines-paid-or-prepared\n");
    for (const { file, line, message } of failures) {
      flag({ file: join(SRC, file), line, message });
    }
    console.error(
      "\n  Le cadeau d'une commande n'est pas dans `order_lines`. Une lecture qui prépare la\n" +
        "  commande l'ajoute (`preparedLinesOf`, `preparedLinesByOrder`) ; une lecture qui ne\n" +
        "  veut que ce que le client paie s'inscrit dans `PAID`, avec sa raison.\n",
    );
    process.exit(1);
  }
  console.log(
    `✓ order-lines-paid-or-prepared : ${String(prepared)} fichier(s) lisent le préparé, ` +
      `${String(Object.keys(PAID).length)} le payé, avec leur raison.`,
  );
}
