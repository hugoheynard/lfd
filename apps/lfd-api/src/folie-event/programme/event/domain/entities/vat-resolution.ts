import type { VatRate } from "../value-objects/vat-rate.js";

/** Ce qui porte un taux : l'événement par ses réglages de paiement, le tarif par son exception. */
export interface CarriesVatRate {
  readonly vatRate: VatRate | null;
}

/**
 * **Le taux de TVA d'un tarif** (`plan-e4.md`, § 5.1) : son exception s'il en
 * a une, sinon celui de l'événement ; `null` : aucun n'est posé. La seule
 * lecture du taux : la publication, la garde, le billet et la simulation
 * passent tous par elle.
 */
export function resolveVatRate(event: CarriesVatRate, ticketType: CarriesVatRate): VatRate | null {
  return ticketType.vatRate ?? event.vatRate;
}
