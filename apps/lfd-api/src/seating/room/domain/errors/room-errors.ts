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
      "Cette salle n'existe pas, ou elle est dans un lieu que vous ne gérez pas : rechargez la liste des salles.",
    );
  }
}

export class InvalidRoomNameError extends DomainError {
  constructor(max: number) {
    super(
      "seating.room.name_invalid",
      `Donnez un nom à la salle, de ${String(max)} caractères au plus.`,
    );
  }
}

export class ArchivedRoomError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.room.archived",
      `La salle « ${name} » est archivée : remettez-la en service d'abord.`,
    );
  }
}
