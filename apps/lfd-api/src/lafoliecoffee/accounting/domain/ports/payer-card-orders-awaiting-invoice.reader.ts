/**
 * **Une commande carte de ce payeur attend-elle sa facture ?**
 * (`plan-facture-carte-regroupee.md`, § 8.6) — la condition de l'immédiat
 * du réglage de facture carte. Lue sous le verrou du payeur. La lecture est
 * LARGE exprès : un faux « oui » programme le changement à la prochaine
 * clôture, un faux « non » donnerait deux régimes à une période.
 */
export abstract class PayerCardOrdersAwaitingInvoiceReader {
  /**
   * Vrai dès qu'une commande pro de ce payeur (passée par lui, par un site qui
   * le suit ou l'a suivi, ou facturée à lui), non annulée, est encaissée par
   * carte sans facture 380.
   */
  abstract hasCardOrderAwaitingInvoice(payerCompanyId: string): Promise<boolean>;
}
