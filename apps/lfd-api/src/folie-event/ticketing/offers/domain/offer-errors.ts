import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * L'événement, la séance ou le tarif n'existe pas, ou il est d'une société
 * que la personne ne gère pas : la même réponse (`plan-e1.md`, § 6).
 */
export class OfferTargetNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.offers.not_found",
      "Cet événement, cette séance ou ce tarif n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la fiche de l'événement.",
    );
  }
}

/** Un brouillon, un annulé ou un archivé n'a pas de billets : un brouillon n'en a jamais. */
export class OfferEventClosedError extends BusinessError {
  constructor(title: string) {
    super(
      "folie_event.offers.event_closed",
      `« ${title} » n'est pas en ligne : on n'offre de billets qu'à un événement publié ou suspendu. Publiez-le d'abord.`,
    );
  }
}

/** Le quota d'offerts de l'événement serait dépassé : rien n'est offert. */
export class OfferQuotaReachedError extends BusinessError {
  constructor(quota: number, held: number, requested: number) {
    super(
      "folie_event.offers.quota_reached",
      `Le quota de cet événement est de ${String(quota)} billets offerts, ${String(held)} le sont déjà : il en reste ${String(Math.max(quota - held, 0))}, et vous en offrez ${String(requested)}. Offrez-en moins, ou relevez le quota sur la fiche de l'événement.`,
    );
  }
}

/** Chaque personne de l'équipe a sa part ; la sienne serait dépassée. */
export class StaffOfferQuotaReachedError extends BusinessError {
  constructor(quota: number, held: number, requested: number) {
    super(
      "folie_event.offers.staff_quota_reached",
      `Chaque personne de l'équipe peut offrir ${String(quota)} billets pour cet événement, et vous en avez déjà offert ${String(held)} : il vous en reste ${String(Math.max(quota - held, 0))}, et vous en offrez ${String(requested)}. Offrez-en moins, ou demandez à relever cette limite sur la fiche de l'événement.`,
    );
  }
}

/** Une offre mal formée : un motif inconnu, une personne sans nom, une note trop longue. */
export class InvalidOfferError extends DomainError {
  constructor(reason: string) {
    super("folie_event.offers.invalid", reason);
  }
}
