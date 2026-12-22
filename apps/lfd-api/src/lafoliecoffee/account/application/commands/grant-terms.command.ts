import type { CollectionMeansName, DeferredTerm } from "@lfd/contracts";

/**
 * Fixe la condition de règlement **convenue** — l'acte proprement staff : le
 * client ne peut que *demander*, seul le commercial *convient*.
 *
 * Commande **staff** (Porte B) : le commercial complète une société **à la
 * place** du client. Contrairement aux commandes client (`actorUserId → roleOf →
 * ensureCompanyAdmin`), son auteur ne sert qu'à **signer**, et elle **ne franchit aucun
 * mur membership** — le staff n'est membre d'aucune société. L'autorisation est
 * portée **en amont** par `AdminAuthGuard` sur la route `admin/*`. Même patron
 * que `CreateCompanyByStaffCommand`, appliqué aux pièces d'activation.
 */
export class GrantTermsCommand {
  constructor(
    readonly companyId: string,
    readonly grantedTerms: readonly DeferredTerm[],
    /** Qui accorde : il signe le moyen posé avec l'accord. */
    readonly staffUserId: string,
    /** Comment le client règlera ; `null` : rien n'est dit (retrait, moyen déjà choisi). */
    readonly collectionMeans: CollectionMeansName | null,
    /**
     * La révision de la fiche lue par l'écran (`If-Match`), ou `null` : rien
     * à comparer (cf. `Company.ensureReadAt`).
     */
    readonly expectedRevision: number | null = null,
  ) {}
}
