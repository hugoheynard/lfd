import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

export class VenueNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.venue.not_found",
      "Ce lieu n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des lieux.",
    );
  }
}

export class InvalidMaxAttendanceError extends DomainError {
  constructor() {
    super(
      "folie_event.venue.max_attendance_invalid",
      "Le nombre maximum de présents doit être un nombre entier, d'au moins 1.",
    );
  }
}

export class IncompleteVenueAddressError extends DomainError {
  constructor() {
    super(
      "folie_event.venue.address_incomplete",
      "L'adresse du lieu doit avoir une rue, un code postal, une ville et un pays en deux lettres (FR).",
    );
  }
}

export class ArchivedVenueError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_event.venue.archived",
      `Le lieu « ${name} » est archivé : remettez-le en service avant de le modifier.`,
    );
  }
}
