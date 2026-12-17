import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * La société à qui l'on veut réserver un article n'existe pas.
 *
 * L'identifiant est opaque, sans clé étrangère (convention de la mercuriale,
 * `plan-articles-sur-mesure.md` § 4) : rien en base ne refuserait une ligne
 * qui ne désigne personne. Le refus est donc posé ici, avant l'écriture.
 */
export class ReservationCompanyNotFoundError extends ResourceNotFoundError {
  constructor(readonly companyId: string) {
    super(
      "catalog.reservation.company_not_found",
      `La société ${companyId} est introuvable : rechargez la fiche client, elle a pu être fusionnée ou le lien est erroné.`,
    );
  }
}

/** L'article est ouvert à tous, ou tenu par l'équipe : le réserver ne restreindrait rien. */
export class ArticleNotReservableError extends BusinessError {
  constructor(readonly sku: string) {
    super(
      "catalog.reservation.not_selected_accounts",
      `L'article ${sku} n'est pas réglé sur « Certains clients » : réglez « Qui peut le commander » dans Catalogue publié, puis réservez-le à ce compte.`,
    );
  }
}

/** Un article détaché d'un article restreint, validé sans que personne ait dit qui peut le commander. */
export class DetachedFromRestrictedError extends BusinessError {
  constructor(
    readonly itemName: string,
    readonly originSku: string,
  ) {
    super(
      "catalog.review.detached_from_restricted",
      `« ${itemName} » vient d'un article qui n'est pas ouvert à tous (${originSku}) : réglez d'abord « Qui peut le commander », puis validez-le.`,
    );
  }
}
