/**
 * L'état de l'e-mail « Votre facture » d'une facture libre, tel que le
 * détail l'affiche. Des VALEURS du contrat (`ManualInvoiceNoticeState`).
 */
export type ManualInvoiceNoticeState = "sent" | "held" | "no_recipient" | "pending";

/** Ce que l'état se lit sur. */
export interface ManualInvoiceNoticeFacts {
  /** La première demande d'e-mail « Votre facture » de la pièce ; `null` : aucune. */
  readonly firstRequestedAt: Date | null;
  /** Une retenue existe et son envoi n'est pas encore demandé. */
  readonly held: boolean;
  /** Le nombre d'adresses que l'e-mail vise aujourd'hui. */
  readonly recipientCount: number;
}

/**
 * **L'état de l'envoi** (`plan-facture-libre.md`, § 2.12 nonies) : parti dès
 * qu'une demande existe — même si les adresses ont changé depuis ; sinon
 * personne à qui l'envoyer ; sinon retenu, en attente du bouton ; sinon en
 * cours (envoi automatique, la demande suit l'émission).
 */
export function manualInvoiceNoticeState(
  facts: ManualInvoiceNoticeFacts,
): ManualInvoiceNoticeState {
  if (facts.firstRequestedAt !== null) {
    return "sent";
  }
  if (facts.recipientCount === 0) {
    return "no_recipient";
  }
  return facts.held ? "held" : "pending";
}
