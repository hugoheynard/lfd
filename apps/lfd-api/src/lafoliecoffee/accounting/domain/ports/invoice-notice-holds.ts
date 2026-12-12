/**
 * **La retenue de l'e-mail « Votre facture »** hors du mode automatique (plan
 * `plan-page-procedure-de-prelevement.md`, § 14 et 14.5). Une facture émise
 * quand l'interrupteur est coupé n'est envoyée qu'au geste « Envoyer aux
 * clients ». Une facture « à envoyer » est une retenue dont l'envoi n'est pas
 * encore DEMANDÉ au bloc `mail` (`sent_at` nul), que le clic ait eu lieu ou
 * non : une demande perdue reste visible, et le bouton la redemande.
 *
 * Une facture LIBRE émise en envoi manuel est retenue de même, sans clôture :
 * elle part au bouton « Envoyer la facture » de son détail
 * (`plan-facture-libre.md`, § 2.12 nonies).
 *
 * Un port par geste (ISP) : l'émission retient, le clic demande (une clôture,
 * ou une facture), l'envoi marque, l'abonné lit.
 */

/** Une retenue neuve : la facture et la clôture de son issue. */
export interface InvoiceNoticeHold {
  readonly invoiceId: string;
  readonly legalEntityId: string;
  /**
   * Recopiée de `MonthlyInvoiceOutcomeKey.periodClosesAt` : la clé de l'envoi
   * d'une clôture ; `null` pour une facture libre, qui part seule.
   */
  readonly periodClosesAt: Date | null;
  readonly heldAt: Date;
}

/** Retenir l'e-mail d'une facture, dans la transaction de son émission. */
export abstract class InvoiceNoticeHolder {
  /** Une facture déjà retenue ne l'est pas deux fois : rien n'est réécrit. */
  abstract hold(hold: InvoiceNoticeHold): Promise<void>;
}

/** Le clic « Envoyer aux clients » d'une clôture. */
export interface InvoiceNoticeSendRequest {
  readonly legalEntityId: string;
  readonly periodClosesAt: Date;
  readonly staffUserId: string;
  readonly at: Date;
}

/**
 * Poser la demande d'envoi sur les retenues non envoyées d'une clôture.
 *
 * Une écriture conditionnée en base plutôt qu'un agrégat chargé puis rangé :
 * la seule règle (« une retenue déjà envoyée ne se redemande pas ») est la
 * condition `sent_at IS NULL` de la mise à jour elle-même, et un chargement
 * séparé ouvrirait une course avec l'envoi qui pose `sent_at`.
 */
export abstract class InvoiceNoticeSendRequests {
  /** @returns les factures dont l'envoi est demandé (vide : rien n'attendait). */
  abstract requestSend(request: InvoiceNoticeSendRequest): Promise<readonly string[]>;
}

/** Le clic « Envoyer la facture » d'une facture libre retenue. */
export interface SingleInvoiceNoticeSendRequest {
  readonly invoiceId: string;
  readonly staffUserId: string;
  readonly at: Date;
}

/**
 * Poser la demande d'envoi sur la retenue d'UNE facture — même écriture
 * conditionnée que {@link InvoiceNoticeSendRequests}, pour la même raison.
 */
export abstract class SingleInvoiceNoticeSendRequests {
  /** @returns `false` : aucune retenue non envoyée pour cette facture. */
  abstract requestSendOf(request: SingleInvoiceNoticeSendRequest): Promise<boolean>;
}

/**
 * Marquer l'e-mail DEMANDÉ, dans la transaction qui écrit les demandes. Une
 * retenue déjà marquée garde sa date ; une facture sans retenue n'écrit rien.
 */
export abstract class InvoiceNoticeSentMarks {
  abstract markSent(invoiceId: string, at: Date): Promise<void>;
}

/** Ce que l'abonné de l'émission demande : l'e-mail de cette facture attend-il ? */
export abstract class InvoiceNoticeHoldReader {
  /** `true` : une retenue existe et son envoi n'est pas encore demandé au bloc `mail`. */
  abstract isUnsent(invoiceId: string): Promise<boolean>;
}
