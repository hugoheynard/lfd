/**
 * **Les sites en attente que ce principal porte** : ceux qui suivent sa
 * facturation à cet instant, en `pending`, non supprimés.
 *
 * L'activation (ou la réactivation) d'un principal les active dans la même
 * transaction (`CarriedSiteActivation`) : sans cette cascade, un site créé
 * sous un principal en attente ou suspendu le resterait. Un niveau suffit —
 * un sous-compte ne peut pas être principal.
 *
 * Port étroit (ISP) : la cascade ne demande que des identifiants, et c'est
 * l'agrégat de chaque site qui retranche ensuite ce qui ne s'active pas.
 */
export abstract class PendingCarriedSitesReader {
  abstract pendingBillingFollowersOf(parentId: string, at: Date): Promise<readonly string[]>;
}
