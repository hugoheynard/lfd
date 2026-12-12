import { LEDGER_EXPORT_MISSING_CODES } from "@lfd/backoffice-contracts";

import { BusinessError, TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de l'**export comptable du mois** (journal VE3). Chacun refuse le
 * fichier ENTIER : un export à trous passerait chez le cabinet pour complet.
 * Lus par la comptabilité sans le code sous les yeux : chacun nomme la pièce
 * et le geste de sortie.
 */

/**
 * Une pièce porte un taux de TVA qui n'a pas de compte : ni dans les comptes
 * de produit de son activité en vigueur à son jour d'émission, ni dans la TVA
 * collectée de la société. Les comptes ne se devinent pas.
 */
export class UnknownVatRateInLedgerError extends BusinessError {
  constructor(
    readonly documentNumber: string,
    readonly ratePercent: number,
  ) {
    super(
      "accounting.ledger_export.unknown_vat_rate",
      `La pièce ${documentNumber} porte un taux de TVA de ${String(ratePercent).replace(".", ",")} % qui n'a pas de compte dans l'export comptable : l'export du mois est refusé en entier. Ajouter le compte de produit de ce taux à l'activité de la pièce (Finance › Activités), daté au plus tard du jour de la pièce, puis relancer l'export ; si c'est la TVA collectée qui manque, demander au cabinet son compte.`,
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

/**
 * Des acheteurs ponctuels du mois vont au compte « clients divers », et la
 * société n'en a pas réglé le code (`plan-facture-libre.md`, § 2.10).
 */
export class SundryCustomersLedgerCodeMissingError extends BusinessError {
  constructor(readonly entityName: string) {
    super(
      "accounting.ledger_export.sundry_customers_code_missing",
      `${entityName} a facturé ce mois des acheteurs ponctuels au compte « clients divers », qui n'a pas de code : l'export du mois est refusé en entier. Régler le code dans Comptabilité › Entités juridiques › Facture libre, puis relancer l'export.`,
    );
  }
}

/**
 * L'activité d'une pièce est introuvable — « BTOB - ventes PF » est semée par
 * une migration, et `manual_invoice` la vise par clé étrangère : la voir
 * manquer dit une base abîmée, pas un geste du staff.
 */
export class LedgerActivityMissingError extends TechnicalError {
  constructor(readonly activityId: string) {
    super(
      "accounting.ledger_export.activity_missing",
      `L'activité ${activityId} est introuvable : l'export du mois est refusé en entier. Signaler l'activité à l'équipe technique.`,
    );
  }
}
