import type { ItemClass } from "../entities/count-cadence.js";

/** Ce que les ventes d'un article ont coûté sur la période. */
export interface SoldItem {
  readonly sku: string;
  readonly costMillicents: bigint;
}

/** A : les articles qui font les premiers 80 % des ventes ; B : jusqu'à 95 % ; C : le reste. */
const A_SHARE = 80n;
const B_SHARE = 95n;
const WHOLE = 100n;

/**
 * **Classe les articles par leur part des ventes** (`plan-stock.md`, § 10.4),
 * en **coût des ventes** : le prix de vente n'est pas au stock, et le coût
 * dit aussi bien où l'argent passe. Un article entre dans une classe si la
 * part cumulée de ceux qui se vendent plus que lui n'en a pas atteint la
 * borne : un seul article qui fait tout est donc un A.
 *
 * Un article qui ne s'est pas vendu, ou dont les pièces n'ont pas de coût
 * connu, n'a pas d'entrée : c'est un C.
 */
export function itemClasses(sold: readonly SoldItem[]): ReadonlyMap<string, ItemClass> {
  const ranked = sold
    .filter(({ costMillicents }) => costMillicents > 0n)
    .sort((a, b) => descending(a.costMillicents, b.costMillicents) || (a.sku < b.sku ? -1 : 1));
  const total = ranked.reduce((sum, { costMillicents }) => sum + costMillicents, 0n);
  const classes = new Map<string, ItemClass>();
  let before = 0n;
  for (const { sku, costMillicents } of ranked) {
    classes.set(sku, classAt(before * WHOLE, total));
    before += costMillicents;
  }
  return classes;
}

function classAt(cumulated: bigint, total: bigint): ItemClass {
  if (cumulated < total * A_SHARE) {
    return "A";
  }
  return cumulated < total * B_SHARE ? "B" : "C";
}

function descending(a: bigint, b: bigint): number {
  if (a === b) {
    return 0;
  }
  return a > b ? -1 : 1;
}
