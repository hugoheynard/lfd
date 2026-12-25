import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des offres cadeau
 * (`documentation/promotions/plan-cadeaux-de-commande.md`). Lus par l'équipe,
 * sans le code sous les yeux : chacun nomme le cas et le geste de sortie.
 */

/** L'article offert n'est pas au catalogue du commerce. 400. */
export class GiftArticleUnknownError extends DomainError {
  constructor(readonly sku: string) {
    super(
      "order_gifts.article_unknown",
      `Aucun article en vente ne porte la référence « ${sku} » : ni la boutique, ni l'équipe ne ` +
        `la voit. Vérifiez-la dans Catalogue publié ; pour l'offrir sans le vendre en ligne, ` +
        `réglez-le sur « Équipe seulement » ou masquez-le à la seule clientèle de l'offre.`,
    );
  }
}

/** Un article au poids ne s'offre pas. 400. */
export class GiftArticleByWeightError extends DomainError {
  constructor(name: string) {
    super(
      "order_gifts.article_by_weight",
      `« ${name} » se vend au poids : on n'offre qu'un article vendu à la pièce.`,
    );
  }
}

/** L'article offert ouvrirait droit à lui-même. 400. */
export class GiftArticleInOperationError extends DomainError {
  constructor(
    name: string,
    readonly operationKey: string,
  ) {
    super(
      "order_gifts.article_in_operation",
      `« ${name} » fait partie de l'opération « ${operationKey} » : il ne peut pas être aussi le ` +
        `cadeau qu'elle donne. Retirez-le de sa sélection, ou choisissez un autre article.`,
    );
  }
}

/** L'article se vend en ligne à la clientèle de l'offre. 409. */
export class GiftArticleSoldOnlineError extends BusinessError {
  constructor(name: string) {
    super(
      "order_gifts.article_sold_online",
      `« ${name} » est en vente en ligne pour la clientèle de cette offre : une commande ne peut ` +
        `pas porter le même article payé et offert. Masquez-le à cette clientèle dans Catalogue ` +
        `publié, puis recommencez.`,
    );
  }
}

/** Le seuil ou le maximum hors bornes. 400. */
export class InvalidGiftLimitError extends DomainError {
  constructor(subject: string, max: number) {
    super(
      "order_gifts.limit_invalid",
      `Le nombre de ${subject} est un entier, de 1 à ${max.toLocaleString("fr-FR")}.`,
    );
  }
}

/** L'article ou l'opération manque. 400. */
export class InvalidGiftReferenceError extends DomainError {
  constructor(subject: string) {
    super("order_gifts.reference_missing", `Choisissez ${subject} avant d'enregistrer l'offre.`);
  }
}

/** 400 — une ligne relue de travers aussi. */
export class InvalidGiftRuleError extends DomainError {
  constructor(readonly rule: string) {
    super(
      "order_gifts.rule_invalid",
      `« ${rule} » n'est pas une règle : un cadeau par article (per_item) ou par commande (per_order).`,
    );
  }
}

/** 400 — une ligne relue de travers aussi. */
export class InvalidGiftAudienceError extends DomainError {
  constructor(readonly audience: string) {
    super(
      "order_gifts.audience_invalid",
      `« ${audience} » n'est pas une clientèle : professionnels (pro), particuliers ` +
        `(public) ou les deux (both).`,
    );
  }
}

/** 400. */
export class InvalidGiftWindowError extends DomainError {
  constructor() {
    super(
      "order_gifts.window_invalid",
      "La fin de l'offre doit venir après son début. Corrigez l'une des deux dates, ou " +
        "retirez la fin pour une offre sans limite.",
    );
  }
}

/** La clé ne désigne aucune opération en cours au commerce. 400. */
export class UnknownGiftOperationError extends DomainError {
  constructor(readonly operationKey: string) {
    super(
      "order_gifts.operation_unknown",
      `Aucune opération en cours ne porte la clé « ${operationKey} ». Vérifiez-la dans ` +
        `Opérations.`,
    );
  }
}

/** 404. */
export class GiftOfferNotFoundError extends ResourceNotFoundError {
  constructor(readonly offerId: string) {
    super("order_gifts.offer_not_found", `Aucune offre cadeau ne porte l'identifiant ${offerId}.`);
  }
}

/** Un seuil sous les commandes déjà servies. 409. */
export class GiftOrderLimitBelowEngagedError extends BusinessError {
  constructor(limit: number, engaged: number) {
    super(
      "order_gifts.order_limit_below_engaged",
      `${String(engaged)} commandes ont déjà ce cadeau : le seuil ne peut pas descendre à ` +
        `${String(limit)}. Mettez au moins ${String(engaged)}, ou suspendez l'offre pour qu'elle ` +
        `n'en serve plus d'autres.`,
    );
  }
}

/** Un maximum sous les pièces déjà offertes. 409. */
export class GiftMaximumBelowEngagedError extends BusinessError {
  constructor(maximum: number, engaged: number) {
    super(
      "order_gifts.max_gifts_below_engaged",
      `${String(engaged)} cadeaux sont déjà dans des commandes : le maximum ne peut pas descendre à ` +
        `${String(maximum)}. Mettez au moins ${String(engaged)}, ou suspendez l'offre pour n'en ` +
        `plus donner.`,
    );
  }
}

/** L'article ou la règle d'une offre déjà servie. 409. */
export class GiftOfferEngagedError extends BusinessError {
  constructor(engaged: number) {
    super(
      "order_gifts.offer_engaged",
      `${String(engaged)} commandes portent déjà ce cadeau : l'article et la règle ne changent ` +
        `plus. Archivez cette offre et créez-en une autre.`,
    );
  }
}

/** 409. */
export class GiftOfferArchivedError extends BusinessError {
  constructor() {
    super(
      "order_gifts.offer_archived",
      "Cette offre est archivée : elle ne se modifie plus et ne rouvre pas. Créez-en une nouvelle.",
    );
  }
}

/** 409. */
export class GiftOfferAlreadyPausedError extends BusinessError {
  constructor() {
    super(
      "order_gifts.offer_already_paused",
      "Cette offre est déjà suspendue. Reprenez-la pour qu'elle serve de nouveau.",
    );
  }
}

/** 409. */
export class GiftOfferNotPausedError extends BusinessError {
  constructor() {
    super(
      "order_gifts.offer_not_paused",
      "Cette offre n'est pas suspendue : il n'y a rien à reprendre.",
    );
  }
}
