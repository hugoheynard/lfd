import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** L'état d'une facture libre, dit à la comptabilité : elle ne lit pas les valeurs de la base. */
const STATE_LABELS: Readonly<Record<string, string>> = {
  due: "à prélever",
  batched: "dans un lot de prélèvement",
  excluded: "écartée du prélèvement",
  collected: "prélevée",
  returned: "revenue impayée de la banque",
  settled_otherwise: "réglée autrement",
  settled_by_transfer: "réglée par virement",
  written_off: "passée en perte",
  nothing_due: "sans rien à régler",
};

/** Un geste que l'état d'encaissement de la facture n'admet pas. */
export class InvoiceCollectionTransitionError extends BusinessError {
  constructor(
    readonly invoiceNumber: string,
    readonly from: string,
    readonly gesture: string,
  ) {
    super(
      "accounting.invoice_collection.transition",
      `La facture ${invoiceNumber} est ${STATE_LABELS[from] ?? from} : elle ne peut pas ${gesture}.`,
    );
  }
}

/** « Réglée autrement » sans note : on ne saurait plus comment. */
export class InvoiceSettlementNoteRequiredError extends DomainError {
  constructor(readonly invoiceNumber: string) {
    super(
      "accounting.invoice_collection.settlement_note_required",
      `Dire comment la facture ${invoiceNumber} a été réglée (virement, chèque, lien de paiement…) : la note est obligatoire.`,
    );
  }
}

/** Une facture à zéro n'attend aucun prélèvement : elle n'a pas à y naître. */
export class InvoiceCollectionAmountError extends DomainError {
  constructor(
    readonly invoiceNumber: string,
    readonly amountCents: number,
  ) {
    super(
      "accounting.invoice_collection.amount_not_positive",
      `La facture ${invoiceNumber} ne peut pas attendre un prélèvement de ${String(amountCents)} centimes : le montant doit être positif.`,
    );
  }
}

/** Aucun suivi : facture inconnue, facture de bons, ou facture à un autre moyen. */
export class InvoiceNotAwaitingCollectionError extends ResourceNotFoundError {
  constructor(readonly invoiceId: string) {
    super(
      "accounting.invoice_collection.not_found",
      `La facture ${invoiceId} n'attend aucun prélèvement : une facture de bons se règle bon par bon, une facture au virement avec « Virement reçu ».`,
    );
  }
}

/** Pourquoi l'avoir attend, et quoi faire avant. */
const CREDIT_REFUSALS = {
  partial:
    "attend son prélèvement, qui débiterait le montant d'avant l'avoir. Choisir « avoir total », puis émettre une nouvelle facture",
  batched: "est dans un lot de prélèvement. Annuler ce lot, ou attendre qu'il soit déposé",
  returned:
    "est revenue impayée de la banque. Traiter d'abord ce retour dans la procédure de prélèvement",
} as const;

/** Un avoir que le prélèvement en cours rendrait faux. */
export class CreditDuringCollectionError extends BusinessError {
  constructor(
    readonly invoiceNumber: string,
    readonly refusal: keyof typeof CREDIT_REFUSALS,
  ) {
    super(
      "accounting.invoice_collection.credit_refused",
      `La facture ${invoiceNumber} ${CREDIT_REFUSALS[refusal]}.`,
    );
  }
}
