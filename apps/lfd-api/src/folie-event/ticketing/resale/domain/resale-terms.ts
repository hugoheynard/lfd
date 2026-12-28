import type { ResalePrice } from "../../../programme/channels/index.js";
import { isInvoiceablePrice } from "../../invoices/domain/purchase-invoice-body.js";

/** Ce qu'une annonce promet au vendeur. */
export interface ListingTerms {
  readonly price: ResalePrice;
  readonly askedCents: number | null;
  readonly paidCents: number;
  readonly feeCents: number;
}

/** Un tarif au moment de vendre : le prix de sa prochaine place, et le taux facturé. */
export interface TypeOnSale {
  readonly currentCents: number;
  readonly vatRatePercent: number | null;
}

/**
 * **Ce que le vendeur reçoit** (`plan-e6.md`, § 6.2) si son billet part à
 * `saleCents` : ce que paie l'acheteur, jamais plus que ce que sa carte a payé,
 * moins les frais. Zéro ou moins : l'annonce n'est pas proposée à ce prix.
 */
export function sellerReceives(
  { paidCents, feeCents }: Pick<ListingTerms, "paidCents" | "feeCents">,
  saleCents: number,
): number {
  return Math.min(paidCents, saleCents) - feeCents;
}

/** À combien l'annonce se vend maintenant ; `null` : le vendeur n'a pas fixé son prix. */
export function salePriceOf(terms: ListingTerms, currentCents: number): number | null {
  return { current: currentCents, paid: terms.paidCents, seller: terms.askedCents }[terms.price];
}

/**
 * Le prix auquel l'annonce peut se vendre maintenant ; `null` : elle n'est pas
 * proposée — il ne resterait rien au vendeur, ou la facture de l'acheteur ne
 * porterait pas ce prix. Le même jugement pour la page et pour la garde.
 */
export function sellablePriceOf(
  terms: ListingTerms,
  { currentCents, vatRatePercent }: TypeOnSale,
): number | null {
  const saleCents = salePriceOf(terms, currentCents);
  return saleCents !== null &&
    sellerReceives(terms, saleCents) > 0 &&
    vatRatePercent !== null &&
    isInvoiceablePrice(saleCents, vatRatePercent)
    ? saleCents
    : null;
}
