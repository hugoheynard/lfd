import {
  ResourceNotFoundError,
  TechnicalError,
} from "../../../platform/shared/errors/app-error.js";

/** Deux applications pour un même type de sujet ou de lieu : laquelle croire ? */
export class DuplicateSeatingApplicationError extends TechnicalError {
  constructor(type: string) {
    super(
      "seating.application.duplicate",
      `Deux applications du plan de table pour « ${type} » : une seule par type.`,
    );
  }
}

/** Le sujet n'existe pas, ou la personne n'y a pas accès : la même réponse. */
export class SeatingSubjectNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.subject.not_found",
      "Cette soirée n'existe pas, ou elle est d'une société que vous ne gérez pas.",
    );
  }
}

/** Le lieu n'existe pas, ou la personne n'y a pas accès : la même réponse. */
export class SeatingPlaceNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.place.not_found",
      "Ce lieu n'existe pas, ou il est d'une société que vous ne gérez pas.",
    );
  }
}
