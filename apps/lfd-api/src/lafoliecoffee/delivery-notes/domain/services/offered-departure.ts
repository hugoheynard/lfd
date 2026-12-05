import type { OrderOfferedValue } from "../../../orders/domain/value-objects/order-offer.js";
import type { DeliveryNoteSource } from "../entities/delivery-note.js";
import { vatSharesOf } from "./delivery-note-sheet.js";

/** Le bon d'une offerte recomposé, et ce que vaut ce qui est parti. */
export interface OfferedDeparture<T extends DeliveryNoteSource> {
  readonly source: T;
  readonly value: OrderOfferedValue;
}

/**
 * **L'offre appliquée au bon recomposé d'une commande offerte ou interne**
 * (`documentation/commandes/passation/la-commande-offerte.md`, § 2.2) — la
 * même règle que la passation (`offeredAmountsOf`) : les lignes et les termes
 * de la composition restent, pour dire ce qui a été offert ; la TVA, ses parts
 * par taux, le total et les parts TTC par taux tombent à zéro.
 *
 * La recomposition sur le livré compte chaque article à son prix : appliquée
 * telle quelle, elle ferait d'une offerte un bon à payer, et poserait un
 * facturable sur une commande qui ne doit rien. Ce qu'elle a compté devient la
 * valeur offerte, celle que la commande garde.
 */
export function offeredDepartureOf<T extends DeliveryNoteSource>(source: T): OfferedDeparture<T> {
  const { terms } = source;
  const value: OrderOfferedValue = {
    totalCents: terms.totalCents,
    htCents: terms.totalCents - terms.vatCents,
    vatCents: terms.vatCents,
    vatShares: vatSharesOf(terms.vatShares) ?? [],
  };
  const ttc = terms.ttcTerms;
  return {
    source: {
      ...source,
      terms: {
        ...terms,
        vatCents: 0,
        vatShares: [],
        totalCents: 0,
        ttcTerms: ttc === null ? null : { ...ttc, byRate: ttc.byRate === null ? null : [] },
      },
    },
    value,
  };
}
