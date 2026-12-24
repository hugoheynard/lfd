import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** La salle n'existe pas, ou son lieu est d'une autre société : la même réponse. */
export class SeatingRoomNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.room.not_found",
      "Cet espace n'existe pas, ou il est dans un lieu que vous ne gérez pas : rechargez la liste des espaces.",
    );
  }
}

export class InvalidRoomNameError extends DomainError {
  constructor(max: number) {
    super(
      "seating.room.name_invalid",
      `Donnez un nom à l'espace, de ${String(max)} caractères au plus.`,
    );
  }
}

export class InvalidRoomAttendanceError extends DomainError {
  constructor() {
    super(
      "seating.room.attendance_invalid",
      "La jauge d'un espace est un nombre entier de personnes, à partir de 1, ou rien.",
    );
  }
}

export class ArchivedRoomError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.room.archived",
      `L'espace « ${name} » est archivé : remettez-le en service d'abord.`,
    );
  }
}
