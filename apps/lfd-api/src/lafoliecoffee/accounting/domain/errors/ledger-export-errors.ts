import { LEDGER_EXPORT_MISSING_CODES } from "@lfd/backoffice-contracts";

import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de l'**export comptable du mois** (journal VE3). Chacun refuse le
 * fichier ENTIER : un export à trous passerait chez le cabinet pour complet.
 * Lus par la comptabilité sans le code sous les yeux : chacun nomme la pièce
 * et le geste de sortie.
 */

/**
 * Une pièce porte un taux de TVA qui n'a pas de compte : le référentiel des
 * taux vit sa vie, les comptes sont une constante qu'on ne devine pas.
 */
export class UnknownVatRateInLedgerError extends BusinessError {
  constructor(
    readonly documentNumber: string,
    readonly ratePercent: number,
  ) {
    super(
      "accounting.ledger_export.unknown_vat_rate",
      `La pièce ${documentNumber} porte un taux de TVA de ${String(ratePercent).replace(".", ",")} % qui n'a pas de compte de produit ni de TVA dans l'export comptable : l'export du mois est refusé en entier. Demander au cabinet les comptes de ce taux, puis les faire ajouter à l'export.`,
    );
  }
}

/**
 * Une pièce dont les montants ne s'équilibrent pas au centime. L'émission
 * l'interdit déjà : la voir ici dit une pièce abîmée, pas un geste du staff.
 */
export class UnbalancedLedgerDocumentError extends TechnicalError {
  constructor(
    readonly documentNumber: string,
    readonly detail: string,
  ) {
    super(
      "accounting.ledger_export.unbalanced_document",
      `La pièce ${documentNumber} ne s'équilibre pas (${detail}) : l'export du mois est refusé en entier pour ne pas envoyer au cabinet une écriture fausse. Signaler la pièce à l'équipe technique.`,
    );
  }
}

/** Une pièce sans jour d'émission lisible : la date d'une écriture ne s'invente pas. */
export class InvalidLedgerDayError extends TechnicalError {
  constructor(
    readonly documentNumber: string,
    readonly day: string,
  ) {
    super(
      "accounting.ledger_export.invalid_day",
      `La pièce ${documentNumber} porte un jour d'émission illisible (« ${day} ») : l'export du mois est refusé en entier. Signaler la pièce à l'équipe technique.`,
    );
  }
}

/**
 * Des clients facturés dans le mois n'ont pas de code comptable figé. Aucun
 * compte par défaut : leurs factures partiraient sur un compte faux.
 */
export class MissingLedgerCodesError extends BusinessError {
  constructor(readonly payerNames: readonly string[]) {
    super(
      LEDGER_EXPORT_MISSING_CODES,
      `Sans code comptable : ${payerNames.map((name) => `« ${name} »`).join(", ")}. L'export du mois est refusé en entier. Figer ${payerNames.length === 1 ? "son code" : "leurs codes"} dans Finance › Codes comptables, puis relancer l'export.`,
    );
  }
}
