import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Le modèle n'existe pas, ou son lieu est d'une autre société : la même réponse. */
export class TableModelNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.table_model.not_found",
      "Ce modèle de table n'existe pas, ou il est d'un lieu que vous ne gérez pas : rechargez la bibliothèque.",
    );
  }
}

export class InvalidTableModelNameError extends DomainError {
  constructor(max: number) {
    super(
      "seating.table_model.name_invalid",
      `Donnez un nom au modèle de table, de ${String(max)} caractères au plus.`,
    );
  }
}

export class InvalidTableModelError extends DomainError {
  constructor(name: string, flaw: string) {
    super("seating.table_model.invalid", `Modèle « ${name} » : ${flaw}`);
  }
}

export class ArchivedTableModelError extends BusinessError {
  constructor(name: string) {
    super(
      "seating.table_model.archived",
      `Le modèle « ${name} » est archivé : remettez-le en service d'abord.`,
    );
  }
}
