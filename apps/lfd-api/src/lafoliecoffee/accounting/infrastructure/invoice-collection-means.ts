import { SEPA_CREDIT_TRANSFER } from "../../../invoicing/channels/body/index.js";
import type { InvoiceCollectionMeans } from "../domain/services/collection-assembly.js";
import {
  invoicePaymentMeansSchema,
  type InvoiceHeader,
} from "../../../invoicing/channels/readings/index.js";

/**
 * **Le moyen d'encaissement qu'une facture a figé** (plan
 * `le-paiement-par-virement.md`, K2, K10), relu sur sa tête : d'abord
 * « rien à payer » (`nothing_due`, plan des commandes à zéro, § 2.4) — une
 * facture à total nul n'a pas de moyen et n'est JAMAIS un prélèvement ;
 * puis le virement pour le code 58. Tout le reste se lit « prélèvement » —
 * le code 59, et `NULL` (sans mandat, ou émise avant le chantier), comme
 * avant.
 *
 * Une forme illisible n'est PAS prise pour un virement : la facture reste
 * « prélèvement », et le lot la juge comme il l'a toujours fait (mandat,
 * ou « sans mandat » qui bloque le dépôt et la nomme).
 */
export function invoiceCollectionMeansOf(
  header: Pick<InvoiceHeader, "paymentMeans" | "nothingDue">,
): InvoiceCollectionMeans {
  if (header.nothingDue) {
    return "nothing_due";
  }
  const parsed = invoicePaymentMeansSchema.safeParse(header.paymentMeans);
  return parsed.success && parsed.data.code === SEPA_CREDIT_TRANSFER
    ? "bank_transfer"
    : "sepa_debit";
}
