/** Ce que l'aperçu de l'annulation constatée lit d'une feuille, sans verrou. */
export interface UndeliveredSheetFacts {
  readonly withdrawn: boolean;
  /** L'instant où le bac a été fermé, ou `null` : la feuille est ouverte. */
  readonly packedAt: Date | null;
  /** `false` : colisée par l'ancien poste, que l'annulation constatée ne défait pas. */
  readonly listed: boolean;
  /** Les bacs de livraison des contenants vivants. */
  readonly liveBinIds: readonly string[];
}

/**
 * La feuille de la commande (rang 1) d'un jour, lue sans verrou pour
 * l'aperçu de l'annulation constatée (`plan-pointage-avant-facture.md`,
 * § 30, mineurs). `null` : la liste à coliser ne l'a pas encore livrée.
 */
export abstract class UndeliveredSheetReader {
  abstract factsOf(serviceDay: string, orderId: string): Promise<UndeliveredSheetFacts | null>;
}
