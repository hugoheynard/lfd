import {
  InvalidOrderMultipleError,
  MinQuantityOffOrderMultipleError,
} from "../errors/order-multiple-errors.js";
import { MIN_QUANTITY_AUDIENCES, type MinQuantities } from "./min-quantities.js";

/** Le plus petit multiple qui dise quelque chose : 1 est l'absence de multiple (Q2). */
export const ORDER_MULTIPLE_FLOOR = 2;

/**
 * **Le multiple de commande d'une déclinaison**, en pièces, par audience
 * (`documentation/catalogue/plan-multiple-de-commande.md`, Q1) : la quantité
 * commandée d'un SKU doit en être un multiple — la plaque de douze pains se
 * vend par douze. `null` = aucun multiple pour cette clientèle.
 *
 * Le jumeau de {@link MinQuantities} : même niveau, même forme, et la même case
 * « suit le défaut ».
 */
export interface OrderMultiples {
  readonly pro: number | null;
  readonly public: number | null;
}

/** Ce que naît toute déclinaison, et ce qu'est tout l'existant : aucun multiple. */
export const NO_ORDER_MULTIPLES: OrderMultiples = { pro: null, public: null };

/**
 * Lit une paire de multiples — valide ou rien : des entiers ≥
 * {@link ORDER_MULTIPLE_FLOOR}, ou `null`.
 *
 * @throws {InvalidOrderMultipleError} un multiple n'est pas un entier ≥ 2.
 */
export function orderMultiples(input: OrderMultiples): OrderMultiples {
  return { pro: multipleOf("pro", input.pro), public: multipleOf("public", input.public) };
}

function multipleOf(audience: "pro" | "public", multiple: number | null): number | null {
  if (multiple !== null && (!Number.isSafeInteger(multiple) || multiple < ORDER_MULTIPLE_FLOOR)) {
    throw new InvalidOrderMultipleError(audience, multiple);
  }
  return multiple;
}

/** Deux paires disent-elles la même chose ? */
export function sameOrderMultiples(left: OrderMultiples, right: OrderMultiples): boolean {
  return left.pro === right.pro && left.public === right.public;
}

/** Une paire vide ne règle rien. */
export function isEmptyOrderMultiples(pair: OrderMultiples): boolean {
  return pair.pro === null && pair.public === null;
}

/**
 * **Le minimum d'une audience est un multiple de son multiple** (Q3) : un
 * minimum de 15 pour une plaque de 12 ne se commanderait jamais. Un minimum
 * vide passe — le multiple fait alors office de minimum.
 *
 * @throws {MinQuantityOffOrderMultipleError} le minimum n'est pas un multiple.
 */
export function ensureMinimumsOnMultiples(
  minimums: MinQuantities,
  multiples: OrderMultiples,
  sku: string,
): void {
  for (const audience of MIN_QUANTITY_AUDIENCES) {
    const minimum = minimums[audience];
    const multiple = multiples[audience];
    if (minimum !== null && multiple !== null && minimum % multiple !== 0) {
      throw new MinQuantityOffOrderMultipleError(sku, audience, minimum, multiple);
    }
  }
}
