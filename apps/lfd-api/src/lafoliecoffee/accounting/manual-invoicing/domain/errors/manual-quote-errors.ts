import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du **devis libre** (`plan-facture-libre.md`, § 2.6, § 2.12
 * decies). Lus par la comptabilité sans le code sous les yeux : chacun nomme
 * le devis, son état réel et le geste de sortie.
 */

/** `2026-12-31` → `31/12/2026`. */
function printedDay(day: string): string {
  const [year, month, date] = day.split("-");
  return `${date ?? ""}/${month ?? ""}/${year ?? ""}`;
}

export class ManualQuoteNotFoundError extends ResourceNotFoundError {
  constructor(quoteId: string) {
    super(
      "accounting.manual_quote.not_found",
      `Le devis ${quoteId} est introuvable : le rechercher dans Finance › Devis.`,
    );
  }
}

/** Un devis envoyé, facturé ou refusé ne se modifie plus. */
export class ManualQuoteNotDraftError extends BusinessError {
  constructor(number: string) {
    super(
      "accounting.manual_quote.not_draft",
      `Le devis ${number} n'est plus un brouillon : il ne se modifie ni ne s'envoie à nouveau. Le dupliquer pour en faire un nouveau brouillon.`,
    );
  }
}

/** Facturer, refuser ou envoyer l'e-mail d'un brouillon. */
export class ManualQuoteStillDraftError extends BusinessError {
  constructor(number: string) {
    super(
      "accounting.manual_quote.still_draft",
      `Le devis ${number} est encore un brouillon : l'envoyer d'abord (« Envoyer le devis »).`,
    );
  }
}

/** Un état final ne se quitte pas. */
export class ManualQuoteClosedError extends BusinessError {
  constructor(number: string, state: "invoiced" | "declined") {
    super(
      "accounting.manual_quote.closed",
      state === "invoiced"
        ? `Le devis ${number} est déjà facturé : sa facture se lit sur son détail. Un devis ne donne qu'une facture ; pour en facturer davantage, le dupliquer.`
        : `Le devis ${number} a été refusé par le client : il ne se facture plus. Le dupliquer pour en proposer un nouveau.`,
    );
  }
}

/** Un exemplaire signé sur un devis que le client a refusé. */
export class ManualQuoteSignedAfterDeclineError extends BusinessError {
  constructor(number: string) {
    super(
      "accounting.manual_quote.signed_after_decline",
      `Le devis ${number} est noté refusé par le client : il ne reçoit pas d'exemplaire signé. Le dupliquer, puis joindre l'exemplaire signé au nouveau devis.`,
    );
  }
}

/** Aucun exemplaire signé à télécharger. */
export class ManualQuoteNotSignedError extends ResourceNotFoundError {
  constructor(number: string) {
    super(
      "accounting.manual_quote.not_signed",
      `Le devis ${number} n'a pas d'exemplaire signé : le joindre depuis sa fiche.`,
    );
  }
}

/** La validité est passée : le devis ne se facture ni ne se refuse plus. */
export class ManualQuoteExpiredError extends BusinessError {
  constructor(number: string, validUntil: string) {
    super(
      "accounting.manual_quote.expired",
      `Le devis ${number} a expiré le ${printedDay(validUntil)} : il ne se facture plus. Le dupliquer pour en émettre un nouveau, à une nouvelle date de validité.`,
    );
  }
}

/** Une validité saisie avant aujourd'hui. */
export class ManualQuoteValidityPastError extends DomainError {
  constructor(validUntil: string, today: string) {
    super(
      "accounting.manual_quote.validity_past",
      `La validité du ${printedDay(validUntil)} est déjà passée (nous sommes le ${printedDay(today)}) : saisir une date de validité à partir d'aujourd'hui.`,
    );
  }
}

/** Un refus sans motif. */
export class ManualQuoteDeclineReasonMissingError extends DomainError {
  constructor(number: string) {
    super(
      "accounting.manual_quote.decline_reason_missing",
      `Le refus du devis ${number} demande un motif : saisir ce que le client a répondu.`,
    );
  }
}

/** « Envoyer le devis » alors que l'e-mail est déjà demandé. */
export class ManualQuoteNoticeAlreadyRequestedError extends BusinessError {
  constructor(number: string) {
    super(
      "accounting.manual_quote.notice_already_requested",
      `L'e-mail du devis ${number} est déjà demandé (envoi automatique, ou un clic précédent) : son état se lit sur le détail du devis.`,
    );
  }
}

/** Personne à qui envoyer « Votre devis ». */
export class ManualQuoteNoticeNoRecipientError extends BusinessError {
  constructor(number: string, oneOff: boolean) {
    super(
      "accounting.manual_quote.notice_no_recipient",
      oneOff
        ? `Le devis ${number} n'a pas d'adresse où partir : l'acheteur ponctuel a été saisi sans e-mail. Télécharger le PDF et le lui remettre.`
        : `Le devis ${number} n'a personne à prévenir : le client n'a ni contact de facturation ni détenteur joignable. Renseigner un contact de facturation sur sa fiche, puis envoyer ; ou télécharger le PDF.`,
    );
  }
}

/** La société n'a pas de préfixe de facturation : aucun numéro de devis ne se compose. */
export class ManualQuotePrefixMissingError extends BusinessError {
  constructor(entityName: string) {
    super(
      "accounting.manual_quote.prefix_missing",
      `La société ${entityName} n'a pas encore de préfixe de facturation : le poser sur sa fiche (Finance › Entités juridiques) avant d'établir un devis.`,
    );
  }
}

/** La société d'un devis rangé est introuvable : son PDF ne se rend pas. */
export class ManualQuoteSellerMissingError extends TechnicalError {
  constructor(legalEntityId: string) {
    super(
      "accounting.manual_quote.seller_missing",
      `La société ${legalEntityId} d'un devis libre est introuvable : son PDF n'est pas rendu. Le signaler à l'équipe technique.`,
    );
  }
}

/** La société d'un devis ne change pas : son numéro porte son préfixe. */
export class ManualQuoteEntityChangedError extends DomainError {
  constructor(number: string) {
    super(
      "accounting.manual_quote.entity_changed",
      `Le devis ${number} est numéroté chez sa société : elle ne change pas. Créer un nouveau devis pour l'autre société.`,
    );
  }
}
