/**
 * **« Envoyer aux clients »** — les e-mails « Votre facture » retenus d'une
 * clôture (plan `plan-page-procedure-de-prelevement.md`, § 14.5), un geste du
 * staff comptable après avoir relu la table des factures.
 */
export class RequestClosureInvoiceNoticesCommand {
  constructor(
    readonly legalEntityId: string,
    /** L'instant ISO de la clôture, tel que l'écran le lit. */
    readonly periodClosesAt: string,
    /** La fiche du staff qui clique : l'intention est à elle seule. */
    readonly staffUserId: string,
    /**
     * La clé d'intention de l'écran (en-tête `Idempotency-Key`) : un double
     * clic ne redemande rien ; un nouveau clic, qui redemande un envoi perdu,
     * en porte une neuve.
     */
    readonly intentKey: string,
  ) {}
}
