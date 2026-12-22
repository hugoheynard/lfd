import {
  BANK_CARD,
  SEPA_CREDIT_TRANSFER,
  SEPA_DIRECT_DEBIT,
} from "../../../invoicing/channels/body/index.js";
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
 * puis le code figé : 58 virement, 48 carte, 59 prélèvement. Sans code
 * (`NULL` : sans mandat, ou émise avant le chantier), la facture se lit
 * « prélèvement ».
 *
 * Une forme illisible n'est prise ni pour un virement ni pour une carte : la
 * facture reste « prélèvement », et le lot la juge comme il l'a toujours fait
 * (mandat, ou « sans mandat » qui bloque le dépôt et la nomme).
 */
export function invoiceCollectionMeansOf(
  header: Pick<InvoiceHeader, "paymentMeans" | "nothingDue">,
): InvoiceCollectionMeans {
  if (header.nothingDue) {
    return "nothing_due";
  }
  const parsed = invoicePaymentMeansSchema.safeParse(header.paymentMeans);
  if (!parsed.success) {
    return "sepa_debit";
  }
  const { code } = parsed.data;
  switch (code) {
    case SEPA_CREDIT_TRANSFER:
      return "bank_transfer";
    case BANK_CARD:
      return "card";
    case SEPA_DIRECT_DEBIT:
      return "sepa_debit";
    default: {
      const unknown: never = code;
      return unknown;
    }
  }
}
