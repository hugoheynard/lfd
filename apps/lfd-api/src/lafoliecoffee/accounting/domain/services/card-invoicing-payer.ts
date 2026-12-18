import type { NamedPayer } from "../entities/payer-billing-mode-history.js";
import { BillingPayerNotFoundError } from "../errors/billing-mode-errors.js";
import {
  NotACardInvoicingPayerError,
  PublicPayerCardGroupingRefusedError,
} from "../errors/card-invoicing-errors.js";
import type { PayerStanding } from "../ports/payer-standing.reader.js";
import type { CardGrouping } from "../value-objects/card-grouping.js";
import { collectionMeansPayerOf } from "./collection-means-payer.js";

/**
 * Le réglage ne se change que sur un payeur : un site qui suit la facturation
 * de son principal prend le réglage du principal — le même payeur que le
 * moyen d'encaissement désigne.
 *
 * @throws {BillingPayerNotFoundError} le compte n'existe pas.
 * @throws {NotACardInvoicingPayerError} le compte est facturé chez un autre.
 */
export function requireCardInvoicingPayer(
  companyId: string,
  standing: PayerStanding | null,
  at: Date,
): NamedPayer {
  if (standing === null) {
    throw new BillingPayerNotFoundError(companyId);
  }
  const { payer, followed } = collectionMeansPayerOf(standing, at);
  if (followed) {
    throw new NotACardInvoicingPayerError(standing.name, payer.name);
  }
  return payer;
}

/**
 * Un client public reçoit ses factures par Chorus Pro, une par commande
 * (`plan-facture-carte-regroupee.md`, § 8.5) : le regroupement lui est
 * refusé à l'écriture. Revenir à la facture par commande reste permis.
 *
 * @throws {PublicPayerCardGroupingRefusedError}
 */
export function ensureCardGroupingAllowedFor(
  standing: PayerStanding,
  grouping: CardGrouping,
): void {
  if (standing.public && grouping === "per_period") {
    throw new PublicPayerCardGroupingRefusedError(standing.name);
  }
}
