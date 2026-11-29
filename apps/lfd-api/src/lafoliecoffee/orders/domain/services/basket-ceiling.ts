import { ttcCentsOf } from "@lfd/money";

import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type { OrderVatMethod } from "../value-objects/order-vat-method.js";
import type { BasketCeiling } from "./basket-pricing-context.js";
import type { BasketDiscount } from "./basket-terms.js";

/**
 * **Le plafond d'un complément de remplacement** (`plan-pointage-avant-facture.md`,
 * § 35, partie 7, révisé par le § 36, B2) — pur.
 *
 * Le remplaçant ne coûte jamais plus que ce que la correction retire au bon de
 * la commande. Le plafond se donne en TTC (la baisse du facturable du bon),
 * mais `priceBasket` compose une commande pro en HT : {@link ceilingNetHtOf}
 * le traduit par l'arithmétique même de la commande (`ttcCentsOf`, une TVA par
 * taux sur le net), et {@link cappedDiscountOf} pose la remise du dépassement
 * en dernière étape, après les remises rejouées.
 */

/** Un plafond posé sur une commande composée en TTC : le complément est toujours pro. */
export class CeilingOutsideLineHtError extends TechnicalError {
  constructor() {
    super(
      "orders.ceiling.not_line_ht",
      "Le plafond d'un remplacement ne se pose que sur une commande composée au HT par ligne : " +
        "rien n'a été écrit. Signalez ce cas à l'équipe technique.",
    );
  }
}

/**
 * **Le plus que les marchandises HT peuvent coûter** pour que leur TTC, à ce
 * taux, ne dépasse pas `maxTtcCents` : le plus grand `H ≥ 0` tel que
 * `ttcCentsOf(H, taux) ≤ maxTtcCents`. Le TTC croît avec le HT : on part de
 * l'estimation au taux, puis on ajuste au centime.
 */
export function ceilingNetHtOf(maxTtcCents: number, vatRate: number): number {
  const ceiling = Math.max(0, Math.trunc(maxTtcCents));
  let htCents = Math.floor((ceiling * 100) / (100 + vatRate));
  while (htCents > 0 && ttcCentsOf(htCents, vatRate) > ceiling) {
    htCents -= 1;
  }
  while (ttcCentsOf(htCents + 1, vatRate) <= ceiling) {
    htCents += 1;
  }
  return htCents;
}

/**
 * La remise retenue, plus la remise du dépassement quand les marchandises
 * remisées passent le plafond — sinon inchangée. Le dépassement est un
 * montant entier, au plus le net : la chaîne l'applique tel quel.
 *
 * @throws {CeilingOutsideLineHtError} un plafond sur une commande `exact_ht`.
 */
export function cappedDiscountOf(
  discount: BasketDiscount,
  subtotalCents: number,
  ceiling: BasketCeiling | null | undefined,
  vatMethod: OrderVatMethod,
): BasketDiscount {
  if (ceiling === null || ceiling === undefined) {
    return discount;
  }
  if (vatMethod !== "line_ht") {
    throw new CeilingOutsideLineHtError();
  }
  const excessCents = subtotalCents - discount.discountCents - Math.max(0, ceiling.maxNetHtCents);
  if (excessCents <= 0) {
    return discount;
  }
  return {
    ...discount,
    discountCents: discount.discountCents + excessCents,
    ceilingDiscount: { cents: excessCents, label: ceiling.label },
  };
}
