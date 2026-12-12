import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de **« Envoyer la facture »** et **« Envoyer l'avoir »**
 * (`plan-facture-libre.md`, § 2.12 nonies). Lus par la comptabilité sans le
 * code sous les yeux : chacun nomme le cas réel et le geste de sortie.
 */

/** Personne à qui envoyer : un ponctuel sans adresse, ou un client sans contact de facturation. */
export class ManualInvoiceNoticeNoRecipientError extends BusinessError {
  constructor(number: string, oneOff: boolean) {
    super(
      "accounting.manual_invoice.notice_no_recipient",
      oneOff
        ? `La pièce ${number} n'a pas d'adresse où partir : l'acheteur ponctuel a été saisi sans e-mail. Télécharger le PDF et le lui remettre.`
        : `La pièce ${number} n'a personne à prévenir : le client n'a ni contact de facturation ni détenteur joignable. Renseigner un contact de facturation sur sa fiche, puis envoyer ; ou télécharger le PDF.`,
    );
  }
}

/** La facture n'est pas retenue : déjà envoyée, ou émise en envoi automatique. */
export class ManualInvoiceNoticeNotHeldError extends BusinessError {
  constructor(number: string) {
    super(
      "accounting.manual_invoice.notice_not_held",
      `La pièce ${number} n'attend pas d'être envoyée : elle est déjà partie, ou son envoi automatique est en cours. Son état d'envoi se lit sur le détail de la facture.`,
    );
  }
}
