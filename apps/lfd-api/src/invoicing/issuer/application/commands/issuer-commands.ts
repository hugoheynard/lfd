import type { SetInvoicePaymentTermsPayload } from "@lfd/contracts";

/**
 * Les gestes de l'émetteur sur sa ligne `invoice_issuer` : personne d'autre
 * ne les appelle.
 */

/**
 * Les mentions de paiement de la facture — pénalités de retard, indemnité de
 * recouvrement, escompte (plan `facture-emise.md`).
 */
export class SetInvoicePaymentTermsCommand {
  constructor(
    readonly legalEntityId: string,
    readonly payload: SetInvoicePaymentTermsPayload,
  ) {}
}

/**
 * L'échéance des factures au virement, en jours après l'émission (V6,
 * `le-paiement-par-virement.md`).
 */
export class SetTransferDueDaysCommand {
  constructor(
    readonly legalEntityId: string,
    readonly days: number,
  ) {}
}

/**
 * Le préfixe de numéro des factures (plan `plan-zero-faille.md`, F14, lot ZA)
 * — un geste à part, jamais un champ de la correction : il se gèle à la
 * première pièce, et un geste sans retour ne se range pas parmi des champs
 * qui se corrigent tous les jours.
 */
export class SetInvoicePrefixCommand {
  constructor(
    readonly legalEntityId: string,
    readonly prefix: string,
  ) {}
}
