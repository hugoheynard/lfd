import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

// ─── Données mal formées (400) ───────────────────────────────────────────────

export class InvalidEventOrderTermsError extends DomainError {
  constructor(readonly reason: string) {
    super("events.order_terms.invalid", `Client et règlement refusés : ${reason}`);
  }
}

// ─── Règles métier (409) ─────────────────────────────────────────────────────

/** L'acheteur désigné n'est pas (ou plus) de ce client. */
export class EventBuyerNotOfCustomerError extends BusinessError {
  constructor(readonly customerName: string) {
    super(
      "events.order_terms.buyer_unknown",
      `La personne choisie n'est pas un acheteur de « ${customerName} » : choisissez-en un dans ` +
        "la liste du client, ou rattachez-la d'abord à ce client depuis sa fiche.",
    );
  }
}

/** Un payeur maison ne se facture pas : `in_house`, et rien d'autre. */
export class EventInHousePayerSettlementError extends BusinessError {
  constructor(readonly customerName: string) {
    super(
      "events.order_terms.in_house_payer",
      `« ${customerName} » est payé par un de nos comptes maison : rien ne lui est facturé. ` +
        "Choisissez le règlement interne, ou un autre client.",
    );
  }
}

/** `in_house` demandé pour un payeur qui n'est pas un compte maison. */
export class EventPayerNotInHouseError extends BusinessError {
  constructor(readonly customerName: string) {
    super(
      "events.order_terms.not_in_house",
      `Le règlement interne est réservé à nos comptes maison, et « ${customerName} » n'est pas ` +
        "payé par l'un d'eux. Choisissez un autre règlement, ou un client maison.",
    );
  }
}

/** `account` demandé quand le payeur ne règle pas au compte. */
export class EventAccountSettlementRefusedError extends BusinessError {
  constructor(
    readonly customerName: string,
    payerIsPublic: boolean,
  ) {
    super(
      "events.order_terms.account_refused",
      `« ${customerName} » ne peut pas régler au compte : son payeur n'a pas de crédit accordé, ` +
        "son prélèvement est bloqué, ou son compte est en attente. " +
        // Le lien est fermé à un payeur public : ne pas y renvoyer.
        (payerIsPublic
          ? "Choisissez le virement, ou réglez ce point sur la fiche client."
          : "Choisissez le virement ou le lien de paiement, ou réglez ce point sur la fiche client."),
    );
  }
}

/** `link` demandé pour un organisme public, qui ne paie jamais par lien. */
export class EventPublicPayerLinkRefusedError extends BusinessError {
  constructor(readonly customerName: string) {
    super(
      "events.order_terms.public_payer_link",
      `Le payeur de « ${customerName} » est un organisme public : il ne règle pas par lien de ` +
        "paiement. Choisissez le virement ou le règlement au compte.",
    );
  }
}

/** Un acompte ne se convient qu'avec un virement ou un lien. */
export class EventDepositNotAllowedError extends BusinessError {
  constructor() {
    super(
      "events.order_terms.deposit_not_allowed",
      "Un acompte ne se convient qu'avec un virement ou un lien de paiement : retirez l'acompte, " +
        "ou changez le règlement.",
    );
  }
}

// ─── Introuvables (404) ──────────────────────────────────────────────────────

/** Le client n'existe pas, ou ne peut pas commander. */
export class EventCustomerNotFoundError extends ResourceNotFoundError {
  constructor(readonly companyId: string) {
    super(
      "events.order_terms.customer_not_found",
      "Ce client est introuvable ou son compte est suspendu ou fermé : rechargez la liste et " +
        "choisissez-en un autre, ou faites rouvrir son compte.",
    );
  }
}
