import type { SeparateInvoiceChoiceView } from "@lfd/contracts";

/**
 * Port de **lecture** de « Ce client peut demander une facture à part », pour
 * la carte de la fiche client.
 */
export abstract class SeparateInvoiceChoiceReader {
  /** Le réglage, et le principal qui paie la société à `at` ; `null` : société inconnue. */
  abstract read(companyId: string, at: Date): Promise<SeparateInvoiceChoiceView | null>;
}
