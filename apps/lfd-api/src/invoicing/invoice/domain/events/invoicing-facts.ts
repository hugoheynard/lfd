import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la **pièce** : son émission et son rendu. Les valeurs sont
 * celles qui ont été écrites ; elles ne se renomment pas.
 */
export const INVOICE_ISSUANCE_FACTS = {
  issued: "invoice.issued",
  creditNoteIssued: "invoice.credit_note_issued",
  documentRendered: "invoice.document_rendered",
  documentRenderFailed: "invoice.document_render_failed",
} as const satisfies Readonly<Record<string, JournalFactType>>;

/**
 * Les faits des **réglages de l'émetteur**, sous le sujet `legal_entity` :
 * chacun finit imprimé sur une pièce opposable.
 */
export const ISSUER_FACTS = {
  /** Les mentions de paiement : pénalités de retard, indemnité de recouvrement, escompte. */
  invoicePaymentTermsChanged: "legal_entity.invoice_payment_terms_changed",
  /** L'échéance des factures au virement, en jours après l'émission. */
  transferDueDaysChanged: "legal_entity.transfer_due_days_changed",
  /** Le préfixe de numéro : libre tant que l'entité n'a rien émis, gelé ensuite. */
  invoicePrefixSet: "legal_entity.invoice_prefix_set",
} as const satisfies Readonly<Record<string, JournalFactType>>;
