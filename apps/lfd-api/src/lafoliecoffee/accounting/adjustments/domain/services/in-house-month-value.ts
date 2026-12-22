import { InHouseOfferedValueIncoherentError } from "../errors/in-house-pointage-errors.js";
import type { InHouseOrder } from "../ports/in-house-orders.reader.js";

/** La TVA d'un taux, en centimes. */
export interface InHouseVatByRate {
  readonly rate: number;
  readonly vatCents: number;
}

/** Ce que des commandes internes valaient, ensemble : la valeur remise aux comptables. */
export interface InHouseValue {
  readonly htCents: number;
  /** Trié par taux croissant, un taux une fois. */
  readonly vatByRate: readonly InHouseVatByRate[];
  readonly ttcCents: number;
}

/** La valeur gardée d'une commande, relue et cohérente. */
interface CheckedValue {
  readonly ttcCents: number;
  readonly vatCents: number;
  readonly shares: readonly InHouseVatByRate[];
}

/**
 * **La TVA d'une commande interne, par taux** : ses parts relues, sommées
 * par taux, et rendues triées.
 *
 * Pur.
 *
 * @throws {InHouseOfferedValueIncoherentError} valeur absente ou incohérente.
 */
export function inHouseOrderVatByRate(order: InHouseOrder): readonly InHouseVatByRate[] {
  return sortedByRate(checkedValueOf(order).shares);
}

/**
 * **Le total d'un restaurant sur ses commandes internes** (plan
 * `plan-restaurants-maison-une-seule-regle.md`, § 2) : la somme des valeurs
 * gardées, en centimes entiers, sans arrondi — les parts sont déjà en
 * centimes. Le HT n'est pas gardé par la commande : il se déduit au total,
 * TTC − TVA. Les commandes lues sont celles du port (non annulées).
 *
 * Pur.
 *
 * @throws {InHouseOfferedValueIncoherentError} une commande sans valeur, ou
 *   dont la valeur ne se somme pas : le total serait faux.
 */
export function inHouseValueOf(orders: readonly InHouseOrder[]): InHouseValue {
  let ttcCents = 0;
  let vatCents = 0;
  const shares: InHouseVatByRate[] = [];
  for (const order of orders) {
    const value = checkedValueOf(order);
    ttcCents += value.ttcCents;
    vatCents += value.vatCents;
    shares.push(...value.shares);
  }
  return { htCents: ttcCents - vatCents, vatByRate: sortedByRate(shares), ttcCents };
}

function checkedValueOf(order: InHouseOrder): CheckedValue {
  const fail = (why: string) => new InHouseOfferedValueIncoherentError(order.orderNumber, why);
  const ttcCents = order.offeredValueCents;
  const vatCents = order.offeredVatCents;
  const shares = order.offeredVatShares;
  if (ttcCents === null || vatCents === null || shares === null) {
    throw fail("valeur, TVA ou parts par taux absentes");
  }
  const amounts = [ttcCents, vatCents, ...shares.map((share) => share.amountCents)];
  if (amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
    throw fail("un montant n'est pas un nombre entier de centimes positif");
  }
  if (vatCents > ttcCents) {
    throw fail("la TVA dépasse le TTC");
  }
  const sharesSum = shares.reduce((sum, share) => sum + share.amountCents, 0);
  if (sharesSum !== vatCents) {
    throw fail(
      `les parts par taux font ${String(sharesSum)} centimes pour une TVA de ${String(vatCents)}`,
    );
  }
  return {
    ttcCents,
    vatCents,
    shares: shares.map((share) => ({ rate: share.rate, vatCents: share.amountCents })),
  };
}

function sortedByRate(shares: readonly InHouseVatByRate[]): readonly InHouseVatByRate[] {
  const byRate = new Map<number, number>();
  for (const share of shares) {
    byRate.set(share.rate, (byRate.get(share.rate) ?? 0) + share.vatCents);
  }
  return [...byRate].sort(([a], [b]) => a - b).map(([rate, vatCents]) => ({ rate, vatCents }));
}
