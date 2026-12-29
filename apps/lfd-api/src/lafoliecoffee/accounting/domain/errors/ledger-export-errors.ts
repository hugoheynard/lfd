import {
  LEDGER_EXPORT_MISSING_CODES,
  LEDGER_EXPORT_SUNDRY_CODE_MISSING,
} from "@lfd/backoffice-contracts";

import {
  BusinessError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Ce qui retient une pièce hors de l'**export comptable** (journal VE3), et ce
 * qui refuse un export entier. Une pièce retenue n'arrête pas les autres, sauf
 * s'il lui manque un code comptable ({@link LedgerExportCodesMissingError}) :
 * elle reste à exporter, avec le message de son erreur à l'écran. Lus par la
 * comptabilité sans le code sous les yeux : chacun nomme le geste de sortie.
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
      `La pièce ${documentNumber} porte un taux de TVA de ${String(ratePercent).replace(".", ",")} % qui n'a pas de compte dans l'export comptable. Ajouter le compte de produit de ce taux à l'activité de la pièce (Finance › Activités), daté au plus tard du jour de la pièce ; si c'est la TVA collectée qui manque, demander au cabinet son compte.`,
    );
  }
}

/** Une vente à un particulier porte un taux que son activité n'a pas. */
export class UnknownVatRateInRetailSaleError extends BusinessError {
  constructor(
    readonly orderNumber: string,
    readonly ratePercent: number,
    activityName: string,
  ) {
    super(
      "accounting.ledger_export.unknown_vat_rate",
      `La vente ${orderNumber} porte un taux de TVA de ${String(ratePercent).replace(".", ",")} % qui n'a pas de compte dans l'activité « ${activityName} » au jour de la vente. Demander au cabinet son compte de produit, puis signaler la vente à l'équipe technique.`,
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
      `La pièce ${documentNumber} ne s'équilibre pas (${detail}) : elle n'est pas envoyée au cabinet. Signaler la pièce à l'équipe technique.`,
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
      `La pièce ${documentNumber} porte un jour d'émission illisible (« ${day} »). Signaler la pièce à l'équipe technique.`,
    );
  }
}

/**
 * Le client de la pièce n'a pas de code comptable figé. Aucun compte par
 * défaut : sa facture partirait sur un compte faux.
 */
export class MissingLedgerCodeError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      LEDGER_EXPORT_MISSING_CODES,
      `« ${payerName} » n'a pas de code comptable. Le figer dans Finance › Codes comptables.`,
    );
  }
}

/**
 * L'acheteur ponctuel de la pièce va au compte « clients divers », et la
 * société n'en a pas réglé le code (`plan-facture-libre.md`, § 2.10).
 */
export class SundryCustomersLedgerCodeMissingError extends BusinessError {
  constructor(readonly entityName: string) {
    super(
      LEDGER_EXPORT_SUNDRY_CODE_MISSING,
      `Le compte « clients divers » de ${entityName} n'a pas de code. Le régler dans Comptabilité › Entités juridiques › Facture libre.`,
    );
  }
}

/**
 * L'activité d'une pièce est introuvable — « BTOB - ventes PF » et
 * « BTOC - ventes PF » sont semées par une migration, et `manual_invoice` la vise par clé étrangère : la voir
 * manquer dit une base abîmée, pas un geste du staff.
 */
export class LedgerActivityMissingError extends TechnicalError {
  constructor(readonly activityId: string) {
    super(
      "accounting.ledger_export.activity_missing",
      `L'activité ${activityId} est introuvable. Signaler l'activité à l'équipe technique.`,
    );
  }
}

/**
 * Un code comptable manque : rien ne part. Exporter le reste couperait la
 * période en deux fichiers, dont un se découvre après coup (décidé par Hugo le
 * 2026-12-21).
 */
export class LedgerExportCodesMissingError extends BusinessError {
  constructor(
    readonly invoiceNumbers: readonly string[],
    reasons: readonly string[],
  ) {
    super(
      "accounting.ledger_export.codes_to_create",
      `Rien n'a été exporté : ${invoiceNumbers.join(", ")} ${invoiceNumbers.length === 1 ? "attend" : "attendent"} un code comptable. ${reasons.join(" ")} Puis relancer l'export.`,
    );
  }
}

/** Aucune pièce ne peut partir : soit tout est déjà exporté, soit le reste est retenu. */
export class NothingToExportError extends BusinessError {
  constructor(readonly entityName: string) {
    super(
      "accounting.ledger_export.nothing_to_export",
      `${entityName} n'a aucune pièce à exporter : tout ce qui peut partir est déjà dans un fichier. Le retrouver dans « Fichiers générés ».`,
    );
  }
}

/**
 * Le premier fichier d'une société dit où il s'arrête : ce que le cabinet a
 * déjà importé avant l'historique ne doit pas se mêler à la suite.
 */
export class LedgerExportStartMissingError extends BusinessError {
  constructor(readonly entityName: string) {
    super(
      "accounting.ledger_export.start_missing",
      `C'est le premier fichier de ${entityName} : choisir la dernière pièce qu'il contient. Si le cabinet a déjà importé des pièces, choisir la dernière importée.`,
    );
  }
}

/** Un premier fichier existe déjà : sa borne ne se choisit plus. */
export class LedgerExportAlreadyStartedError extends BusinessError {
  constructor(readonly entityName: string) {
    super(
      "accounting.ledger_export.already_started",
      `${entityName} a déjà son premier fichier. Recharger la page : le suivant prend tout ce qui n'est pas encore parti.`,
    );
  }
}

/** La borne du premier fichier n'est pas une pièce à exporter de la société. */
export class LedgerExportBoundUnknownError extends BusinessError {
  constructor(readonly invoiceNumber: string) {
    super(
      "accounting.ledger_export.bound_unknown",
      `La pièce ${invoiceNumber} n'est pas à exporter pour cette société. Recharger la page et choisir une pièce de la liste.`,
    );
  }
}

/**
 * Le premier fichier couvre ce que le cabinet a déjà : une pièce retenue en
 * sortirait, et repartirait plus tard en double.
 */
export class LedgerExportStartIncompleteError extends BusinessError {
  constructor(readonly invoiceNumbers: readonly string[]) {
    super(
      "accounting.ledger_export.start_incomplete",
      `Le premier fichier doit être complet, et ${invoiceNumbers.join(", ")} ne ${invoiceNumbers.length === 1 ? "peut" : "peuvent"} pas s'écrire. Corriger ce que l'écran indique pour ${invoiceNumbers.length === 1 ? "cette pièce" : "ces pièces"}, puis recommencer.`,
    );
  }
}

/** L'export par mois ne retenait rien : un onglet resté ouvert ressortirait des pièces déjà parties. */
export class MonthlyLedgerExportRetiredError extends BusinessError {
  constructor() {
    super(
      "accounting.ledger_export.monthly_retired",
      "L'export comptable a changé : recharger la page. Il ne se fait plus par mois, et chaque pièce ne part qu'une fois.",
    );
  }
}

/** Aucun export sous cet identifiant. */
export class LedgerExportNotFoundError extends ResourceNotFoundError {
  constructor(readonly exportId: string) {
    super(
      "accounting.ledger_export.not_found",
      "Ce fichier est introuvable dans l'historique. Recharger la page.",
    );
  }
}

/** Une pièce libre saisie sans activité : elle seule est retenue, les autres partent. */
export class LedgerPieceUnclassifiedError extends BusinessError {
  constructor(readonly documentNumber: string) {
    super(
      "accounting.ledger_export.piece_unclassified",
      `La pièce ${documentNumber} est une facture libre sans activité comptable : aucun compte de vente ne lui est donné, et elle reste hors du fichier. Choisir son activité sur sa fiche (Finance › Devis / Factures libres), ou la tenir hors circuits.`,
    );
  }
}
