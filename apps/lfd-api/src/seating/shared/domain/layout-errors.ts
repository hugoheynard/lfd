import { BusinessError, DomainError } from "../../../platform/shared/errors/app-error.js";

export class InvalidFloorError extends DomainError {
  constructor(min: number, max: number) {
    super(
      "seating.floor.invalid",
      `La largeur et la longueur de l'espace vont de ${metres(min)} à ${metres(max)} mètres.`,
    );
  }
}

/** Une table mal décrite ; la phrase dit laquelle et ce qu'il faut corriger. */
export class InvalidTableError extends DomainError {
  constructor(message: string) {
    super("seating.table.invalid", message);
  }
}

/** Une porte mal décrite ; la phrase dit laquelle et ce qu'il faut corriger. */
export class InvalidDoorError extends DomainError {
  constructor(message: string) {
    super("seating.door.invalid", message);
  }
}

export class TooManyDoorsError extends BusinessError {
  constructor(max: number) {
    super("seating.door.too_many", `Un espace a ${String(max)} portes au plus.`);
  }
}

export class InvalidPartitionError extends DomainError {
  constructor(message: string) {
    super("seating.partition.invalid", message);
  }
}

export class PartitionNumberTakenError extends BusinessError {
  constructor(number: number) {
    super(
      "seating.partition.number_taken",
      `Deux cloisons portent le numéro ${String(number)} : rechargez l'espace, puis refaites votre changement.`,
    );
  }
}

export class TooManyPartitionsError extends BusinessError {
  constructor(max: number) {
    super("seating.partition.too_many", `Un espace a ${String(max)} cloisons au plus.`);
  }
}

/** Un bar, un meuble ou une zone mal décrit ; la phrase dit lequel. */
export class InvalidBlockError extends DomainError {
  constructor(message: string) {
    super("seating.block.invalid", message);
  }
}

export class BlockNumberTakenError extends BusinessError {
  constructor(number: number) {
    super(
      "seating.block.number_taken",
      `Deux éléments portent le numéro ${String(number)} : rechargez l'espace, puis refaites votre changement.`,
    );
  }
}

export class TooManyBlocksError extends BusinessError {
  constructor(max: number) {
    super("seating.block.too_many", `Un espace a ${String(max)} bars, meubles et zones au plus.`);
  }
}

export class TableNumberTakenError extends BusinessError {
  constructor(number: number) {
    super(
      "seating.table.number_taken",
      `Il y a déjà une table ${String(number)} : donnez un autre numéro.`,
    );
  }
}

export class TooManyTablesError extends BusinessError {
  constructor(max: number) {
    super("seating.table.too_many", `Un espace a ${String(max)} tables au plus.`);
  }
}

/** Quelqu'un d'autre a écrit depuis que la fiche est ouverte. */
export class StaleSeatingVersionError extends BusinessError {
  constructor(label: string) {
    super(
      "seating.version.stale",
      `Quelqu'un a modifié « ${label} » depuis que vous l'avez ouvert : rechargez, puis refaites votre changement.`,
    );
  }
}

function metres(cm: number): string {
  return String(cm / 100);
}
