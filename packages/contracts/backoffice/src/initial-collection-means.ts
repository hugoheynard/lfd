import { collectionMeansSchema, type CollectionMeansName } from "@lfd/contracts";
import { z } from "zod";

/**
 * ── LE PREMIER CHOIX DU MOYEN D'ENCAISSEMENT ────────────────────────────────
 *
 * `GET` et `PUT /admin/companies/:companyId/collection-means/initial`, sous le
 * droit **sociétés** : ce que lit et confirme celui qui accorde le paiement au
 * compte (`documentation/comptabilite/plan-paiement-au-compte-en-procedure.md`).
 * Changer un moyen déjà suivi par des commandes reste un geste comptable.
 */
export const initialCollectionMeansPayloadSchema = z.strictObject({
  means: collectionMeansSchema,
});
export type InitialCollectionMeansPayload = z.infer<typeof initialCollectionMeansPayloadSchema>;

/** Le moyen choisi chez une entité, programmé compris. */
export interface ChosenCollectionMeans {
  readonly legalEntityId: string;
  readonly means: CollectionMeansName;
  /** ISO — quand il prendra effet, s'il est programmé ; `null` : il vaut déjà. */
  readonly effectiveAt: string | null;
}

export interface InitialCollectionMeansView {
  /** Faux pour un site facturé chez son principal : il en prend le moyen. */
  readonly requiresChoice: boolean;
  /** Le paiement au compte est accordé. */
  readonly onAccount: boolean;
  /** Les entités en service où un moyen est choisi ; vide : personne n'a choisi. */
  readonly chosen: readonly ChosenCollectionMeans[];
  /**
   * Les moyens que le premier choix accepterait de cette route, le paiement au
   * compte supposé accordé. Les autres reviennent à la comptabilité, ou ne
   * conviennent pas à ce client.
   */
  readonly choices: readonly CollectionMeansName[];
  /**
   * Il commande au compte et personne n'a dit comment il règle, ni choix ni
   * mandat signé : il est facturé au prélèvement par défaut.
   */
  readonly toConfirm: boolean;
}

/**
 * Un client de l'entité dont le moyen reste à confirmer —
 * `GET /admin/accounting/legal-entities/:id/payers/means-to-confirm`.
 */
export interface PayerMeansToConfirm {
  readonly companyId: string;
  readonly name: string;
}
