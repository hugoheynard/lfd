import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Inconnue, d'un autre espace, ou d'un lieu d'une autre société : la même réponse. */
export class SeatingSetupNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.setup.not_found",
      "Cette mise en place n'existe pas dans cet espace, ou elle est dans un lieu que vous ne gérez pas : rechargez l'espace.",
    );
  }
}

export class InvalidSetupNameError extends DomainError {
  constructor(max: number) {
    super(
      "seating.setup.name_invalid",
      `Donnez un nom à la mise en place, de ${String(max)} caractères au plus.`,
    );
  }
}

export class SetupNameTakenError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.setup.name_taken",
      `Cet espace a déjà une mise en place « ${name} » en service : donnez un autre nom à celle-ci, ou archivez l'autre.`,
    );
  }
}

export class ArchivedSetupError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.setup.archived",
      `La mise en place « ${name} » est archivée : remettez-la en service, ou choisissez-en une autre.`,
    );
  }
}

/** L'espace a rétréci depuis qu'elle a été dessinée. */
export class SetupOutsideRoomError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.setup.outside_room",
      `La mise en place « ${name} » a des tables hors de l'espace : corrigez-la d'abord.`,
    );
  }
}

/** Le nouveau dessin d'un espace laisserait dehors des tables en service. */
export class SetupsLeftOutsideError extends BusinessError {
  constructor(names: readonly string[]) {
    const listed = names.map((name) => `« ${name} »`).join(", ");
    super(
      "seating.setup.left_outside",
      names.length === 1
        ? `La mise en place ${listed} a des tables hors de l'espace : rapprochez-les ou archivez-la, puis enregistrez à nouveau.`
        : `Les mises en place ${listed} ont des tables hors de l'espace : rapprochez-les ou archivez-les, puis enregistrez à nouveau.`,
    );
  }
}
