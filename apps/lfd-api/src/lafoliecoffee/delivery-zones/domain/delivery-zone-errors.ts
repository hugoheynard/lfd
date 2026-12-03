import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../platform/shared/errors/app-error.js";

/** La zone de livraison visée n'existe pas (**404**). */
export class DeliveryZoneNotFoundError extends ResourceNotFoundError {
  constructor(readonly id: string) {
    super("delivery_zone.not_found", "Zone de livraison introuvable.");
  }
}

/** Un préfixe est déjà couvert par une autre zone (**409**) — un préfixe, une zone. */
export class DuplicatePostalCodeError extends BusinessError {
  constructor(readonly prefix: string) {
    super(
      "delivery_zone.duplicate_postal_code",
      `Le code postal « ${prefix} » est déjà couvert par une zone de livraison.`,
    );
  }
}

/**
 * Une zone qu'une promotion nomme, archivée comprise (**409**) — `documentation/promotions/promotions.md`, § 2.14 : une
 * promotion garde la trace de ses zones.
 */
export class DeliveryZoneTargetedByPromotionError extends BusinessError {
  constructor(
    readonly promotionName: string,
    readonly archived: boolean,
  ) {
    super(
      "delivery_zone.targeted_by_promotion",
      `Cette zone est nommée par la promotion « ${promotionName} »${archived ? " (archivée)" : ""} : une promotion garde la trace de ses zones.`,
    );
  }
}

/** Une plage de fenêtres vide ou à l'envers (**400**). */
export class DeliveryZoneWindowRangeError extends DomainError {
  constructor(start: string, end: string) {
    super(
      "delivery_zone.windows.range",
      `La plage ${start}–${end} ne va nulle part : mettez une fin postérieure au début.`,
    );
  }
}

/**
 * Un pas qui ne découpe pas la plage en morceaux égaux (**400**) : le dernier
 * morceau, tronqué, serait un créneau que personne n'a voulu.
 */
export class DeliveryZoneWindowStepError extends DomainError {
  constructor(slotMinutes: number, start: string, end: string) {
    super(
      "delivery_zone.windows.step",
      `Un pas de ${String(slotMinutes)} min ne découpe pas la plage ${start}–${end} en morceaux égaux : ` +
        `choisissez un pas qui divise la plage, ou ajustez ses bornes.`,
    );
  }
}

/** Un badge vide (**400**) : `null` dit « pas de pastille », la chaîne vide ne dit rien. */
export class DeliveryZoneWindowBadgeEmptyError extends DomainError {
  constructor() {
    super(
      "delivery_zone.windows.badge_empty",
      "Le badge est vide : écrivez un texte, ou retirez la pastille.",
    );
  }
}

/** Deux règles du même jour se recouvrent (**409**) : la même heure serait offerte deux fois. */
export class DeliveryZoneWindowRulesOverlapError extends BusinessError {
  constructor(first: string, second: string) {
    super(
      "delivery_zone.windows.overlap",
      `Les plages ${first} et ${second} se chevauchent : ajustez leurs bornes, ou n'en gardez qu'une.`,
    );
  }
}

/** La règle à retirer n'est pas dans la grille de la zone (**404**). */
export class DeliveryZoneWindowRuleNotFoundError extends ResourceNotFoundError {
  constructor(label: string) {
    super(
      "delivery_zone.windows.rule_not_found",
      `La plage ${label} n'est pas dans la grille de cette zone : rechargez l'écran.`,
    );
  }
}

/**
 * Une zone générée sans aucune plage (**409**) : ses clients ne pourraient
 * demander aucune fenêtre, et toute livraison y serait refusée.
 */
export class DeliveryZoneGeneratedWithoutRulesError extends BusinessError {
  constructor() {
    super(
      "delivery_zone.windows.generated_without_rules",
      "Une zone aux fenêtres générées doit avoir au moins une plage : ajoutez-en une, ou laissez les fenêtres au commercial.",
    );
  }
}
