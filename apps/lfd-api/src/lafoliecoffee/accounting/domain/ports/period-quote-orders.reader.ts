import type { InvoiceableOrder } from "../services/monthly-invoicing.js";

/**
 * Port de **lecture** de commandes déjà choisies, chiffrables comme la clôture
 * les a lues (`InvoiceableOrder`) : c'est sur elles que l'empreinte d'un devis
 * de période se recalcule et que son document se rend (QD4, QD5), et contre
 * elles que l'émission vérifie, sous le verrou, que rien n'a changé
 * (`liveGroupUnderLock`).
 */
export abstract class PeriodQuoteOrdersReader {
  /**
   * Les commandes demandées, **annulées retirées** — la règle de l'émission
   * (`withoutCancelled`) : une commande annulée depuis le rangement ne sera
   * pas facturée, le devis ne la chiffre plus.
   */
  abstract liveOrdersOf(orderIds: readonly string[]): Promise<readonly InvoiceableOrder[]>;
}
