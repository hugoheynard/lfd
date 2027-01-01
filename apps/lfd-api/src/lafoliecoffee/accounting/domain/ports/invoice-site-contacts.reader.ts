import type { NoticeAddress } from "../services/collection-notice-recipient.js";

/**
 * Les adresses des **rôles facturation du sous-compte** dont une facture ne
 * porte que les bons : ses contacts au rôle `billing` et ses membres au rôle
 * `billing`. Personne quand la pièce porte les bons de plusieurs sociétés, ou
 * seulement ceux du payeur (`soleSiteOf`).
 *
 * Port à part de `PayerNoticeContactsReader` (ISP) : l'avis de prélèvement
 * ne connaît que le payeur.
 */
export abstract class InvoiceSiteContactsReader {
  /**
   * @param orderIds TOUS les bons de la pièce : la règle se juge sur l'ensemble.
   *
   * Dans un ordre stable (société, puis ancienneté), chaque adresse avec qui
   * elle désigne (`contact:<id>`, `user:<id>`) ; doublons possibles,
   * l'appelant dédoublonne.
   */
  abstract billingContactsOf(
    orderIds: readonly string[],
    payerCompanyId: string,
  ): Promise<readonly NoticeAddress[]>;
}
