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
