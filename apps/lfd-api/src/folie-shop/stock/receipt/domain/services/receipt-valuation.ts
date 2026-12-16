import type { ApproachCost } from "../../../channels/purchasing/index.js";
import { RATE_SCALE } from "../value-objects/exchange-rate.js";
import { splitByLargestRemainder } from "./largest-remainder.js";

const MILLICENTS_PER_CENT = 1_000n;
const MILLICENTS_PER_EURO = 100n * MILLICENTS_PER_CENT;

/** Une ligne reçue, son prix et le taux de sa devise. */
export interface PricedPieces {
  /** Reçues, abîmées comprises : elles ont été payées. */
  readonly pieces: number;
  readonly unitPriceMinor: number;
  readonly currencyExponent: number;
  readonly perEuroMicros: bigint;
}

/** Ce qu'une ligne fait entrer au stock, en millicentimes d'euro. */
export interface LineValue {
  readonly goodsMillicents: bigint;
  /** Sa part des frais d'approche. */
  readonly landedMillicents: bigint;
}

export interface ReceiptValuation {
  /** Dans l'ordre des lignes reçues. */
  readonly lines: readonly LineValue[];
  /** Les frais que rien ne pouvait porter : aucune ligne de commande n'a reçu de pièce. */
  readonly unallocatedMillicents: bigint;
}

/**
 * **La valeur qui entre à la réception** (`plan-stock.md`, § 9.1) : le prix
 * fournisseur converti par ligne, puis chaque frais réparti par sa clé. La
 * conversion d'abord : la clé « à la valeur » se lit en euros. La somme des
 * parts de chaque frais redonne exactement le frais.
 */
export function valueReceipt(
  lines: readonly PricedPieces[],
  costs: readonly ApproachCost[],
): ReceiptValuation {
  const goods = lines.map(goodsInMillicents);
  const pieces = lines.map((line) => BigInt(line.pieces));
  const landed = goods.map(() => 0n);
  let unallocated = 0n;
  for (const cost of costs) {
    const split = splitApproachCost(cost, goods, pieces);
    split.shares.forEach((share, index) => {
      landed[index] = (landed[index] ?? 0n) + share;
    });
    unallocated += split.unallocatedMillicents;
  }
  return {
    lines: goods.map((goodsMillicents, index) => ({
      goodsMillicents,
      landedMillicents: landed[index] ?? 0n,
    })),
    unallocatedMillicents: unallocated,
  };
}

/** Un frais réparti : la part de chaque ligne, et ce que rien ne pouvait porter. */
export interface SplitCost {
  readonly shares: readonly bigint[];
  readonly unallocatedMillicents: bigint;
}

/**
 * **Répartit un frais par sa clé** (§ 4.5), à la réception comme après elle.
 * Les parts et le non-réparti redonnent exactement le frais.
 *
 * Des marchandises toutes gratuites n'ont pas de valeur où répartir : la clé
 * « à la valeur » retombe alors sur le nombre de pièces.
 *
 * @param goods la valeur des marchandises de chaque ligne, en millicentimes.
 * @param pieces les pièces reçues de chaque ligne, dans le même ordre.
 */
export function splitApproachCost(
  cost: ApproachCost,
  goods: readonly bigint[],
  pieces: readonly bigint[],
): SplitCost {
  const weights = {
    value: goods.some((value) => value > 0n) ? goods : pieces,
    pieces,
  } as const;
  const amount = BigInt(cost.amountCents) * MILLICENTS_PER_CENT;
  const shares = splitByLargestRemainder(amount, weights[cost.allocation]);
  return {
    shares,
    unallocatedMillicents: amount - shares.reduce((sum, share) => sum + share, 0n),
  };
}

/**
 * Le prix d'une ligne entière en euros (§ 4.6) : pièces × prix, divisé par le
 * taux, arrondi **une fois**, la moitié vers le haut. Jamais par pièce :
 * l'arrondi s'y multiplierait par les pièces.
 */
export function goodsInMillicents(line: PricedPieces): bigint {
  const minor = BigInt(line.pieces) * BigInt(line.unitPriceMinor);
  const numerator = minor * MILLICENTS_PER_EURO * RATE_SCALE;
  const denominator = 10n ** BigInt(line.currencyExponent) * line.perEuroMicros;
  return (numerator * 2n + denominator) / (denominator * 2n);
}
