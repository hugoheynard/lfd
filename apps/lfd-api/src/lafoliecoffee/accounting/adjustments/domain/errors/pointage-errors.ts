import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** La note d'un pointage dépasse ce que la base garde. */
export class PointageNoteTooLongError extends DomainError {
  constructor(max: number) {
    super(
      "accounting.pointage.note_too_long",
      `La note d'un pointage tient en ${String(max)} caractères : raccourcissez-la, puis pointez de nouveau.`,
    );
  }
}

/** Un lot de pointage vide, ou plus large que ce qu'une transaction tient. */
export class PointageBatchInvalidError extends DomainError {
  constructor(reason: string) {
    super("accounting.pointage.batch_invalid", reason);
  }
}

/** Le pointage a déjà été retiré : il ne se retire pas deux fois. */
export class PointageAlreadyRetractedError extends BusinessError {
  constructor(orderReference: string) {
    super(
      "accounting.pointage.already_retracted",
      `Le pointage du bon ${orderReference} a déjà été retiré : relisez la clôture, le bon y est de nouveau « à pointer ».`,
    );
  }
}

/** Aucun pointage vivant sur cette commande : rien à dépointer. */
export class LivePointageNotFoundError extends ResourceNotFoundError {
  constructor(orderId: string) {
    super(
      "accounting.pointage.not_found",
      `La commande ${orderId} n'a aucun pointage en cours : il n'y a rien à dépointer. Relisez la clôture.`,
    );
  }
}

/**
 * **Le lot est refusé en entier** : au moins un bon a un écart, ou n'est pas
 * dans la facture à venir du payeur. Rien n'est pointé ; la phrase nomme
 * chaque bon fautif et dit quoi faire.
 */
export class PointageRefusedError extends BusinessError {
  constructor(faults: readonly string[]) {
    super(
      "accounting.pointage.refused",
      `Rien n'est pointé : ${String(faults.length)} bon(s) ne peuvent pas l'être — ${faults.join(" ; ")}. ` +
        "Réglez ces écarts (ou retirez ces bons de la sélection), puis pointez de nouveau.",
    );
  }
}

/** Le payeur du pointage est introuvable dans l'annuaire. */
export class PointagePayerNotFoundError extends ResourceNotFoundError {
  constructor(companyId: string) {
    super(
      "accounting.pointage.payer_not_found",
      `Le client ${companyId} est introuvable : relisez la clôture, puis pointez depuis la ligne de ce client.`,
    );
  }
}

/** Un jour de la fenêtre des clôtures ne se lit pas à Paris. */
export class PointageWindowInvalidError extends DomainError {
  constructor(day: string) {
    super(
      "accounting.pointage.window_invalid",
      `Le jour ${day} ne se lit pas à l'heure de Paris : choisissez une autre fenêtre.`,
    );
  }
}
