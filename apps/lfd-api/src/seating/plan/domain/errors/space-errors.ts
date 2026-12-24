import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

export class PlanSpaceNotFoundError extends ResourceNotFoundError {
  constructor() {
    super("seating.space.not_found", "Cet espace n'est plus dans le plan : rechargez-le.");
  }
}

export class SpaceAlreadyPlacedError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.space.already_placed",
      `« ${name} » est déjà dans ce plan : déplacez-le, ou choisissez un autre espace.`,
    );
  }
}

/** Une mise en place se pose dans SON espace : sans lui, elle n'a pas de sol. */
export class SetupWithoutSpaceError extends DomainError {
  constructor() {
    super(
      "seating.space.setup_without_room",
      "Une mise en place va avec son espace : choisissez l'espace d'abord, ou commencez sans table.",
    );
  }
}

export class BareSpaceError extends BusinessError {
  constructor() {
    super(
      "seating.space.bare",
      "Cet espace a été dessiné vide : il n'a pas de mise en place à choisir. Posez ses tables une à une.",
    );
  }
}

/** L'espace du plan est une copie : celui du lieu a pu grandir depuis. */
export class SetupOutsideSpaceError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.space.setup_outside",
      `La mise en place « ${name} » ne tient pas dans cet espace, copié avant que ses dimensions ne changent : choisissez-en une autre, ou retirez l'espace du plan et posez-le à nouveau.`,
    );
  }
}

export class SpacesOverlapError extends BusinessError {
  constructor(name: string, other: string) {
    super(
      "seating.space.overlap",
      `« ${name} » recouvrirait « ${other} ». Posez-le à côté : deux espaces peuvent se toucher.`,
    );
  }
}

export class LastSpaceError extends BusinessError {
  constructor() {
    super(
      "seating.space.last",
      "C'est le seul espace de ce plan. Posez-en un autre avant de le retirer.",
    );
  }
}

export class TooManySpacesError extends BusinessError {
  constructor(max: number) {
    super("seating.space.too_many", `Un plan a ${String(max)} espaces au plus.`);
  }
}

export class InvalidSpaceSpotError extends DomainError {
  constructor() {
    super(
      "seating.space.spot_invalid",
      "Cet espace est trop loin des autres : posez-le plus près.",
    );
  }
}
