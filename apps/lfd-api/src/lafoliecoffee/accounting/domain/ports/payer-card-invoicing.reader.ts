import type { PayerCardGroupingEntry } from "../services/card-grouping-timeline.js";

/**
 * Port de LECTURE du réglage de facture carte d'un payeur (ISP : la fiche ne
 * programme rien) — ses segments, annulés compris ; vide s'il n'a jamais
 * rien changé.
 */
export abstract class PayerCardInvoicingReader {
  abstract entriesOf(
    legalEntityId: string,
    payerCompanyId: string,
  ): Promise<readonly PayerCardGroupingEntry[]>;
}
