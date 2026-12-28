import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/** Un code du journal mal formé : le cabinet ne l'importerait pas. */
export class InvalidLedgerCodeError extends DomainError {
  constructor(what: string, code: string) {
    super(
      "folie_event.ledger.code_invalid",
      `${what} « ${code} » n'est pas un code lisible par le cabinet : écrivez de 1 à 20 lettres majuscules ou chiffres, sans espace.`,
    );
  }
}

/** Le journal du commerce ne se partage pas : deux suites s'y mêleraient. */
export class CommerceJournalCodeError extends DomainError {
  constructor(code: string) {
    super(
      "folie_event.ledger.commerce_journal",
      `Le journal « ${code} » est celui de La Folie Coffee : choisissez avec le cabinet un code propre à Folie Events.`,
    );
  }
}

/** Un taux écrit deux fois dans une liste : le compte à prendre serait ambigu. */
export class DuplicateLedgerRateError extends DomainError {
  constructor(what: string, ratePercent: number) {
    super(
      "folie_event.ledger.rate_duplicated",
      `Le taux de ${frenchRate(ratePercent)} % est écrit deux fois dans les ${what} : gardez un seul compte par taux.`,
    );
  }
}

/** Un taux qui n'est pas un pourcentage positif. */
export class InvalidLedgerRateError extends DomainError {
  constructor(ratePercent: number) {
    super(
      "folie_event.ledger.rate_invalid",
      `Le taux ${String(ratePercent)} n'est pas un pourcentage positif : écrivez-le comme sur la facture (20, 10, 5.5).`,
    );
  }
}

/** Les particuliers et les sociétés sur un même compte : le cabinet ne les distinguerait plus. */
export class SameCustomerAccountsError extends DomainError {
  constructor(code: string) {
    super(
      "folie_event.ledger.customer_accounts_same",
      `Le compte des particuliers et celui des sociétés valent tous deux « ${code} » : donnez-leur deux codes différents.`,
    );
  }
}

/** Le journal ne change plus après un premier fichier : deux suites se mêleraient chez le cabinet. */
export class LedgerJournalFrozenError extends BusinessError {
  constructor(current: string) {
    super(
      "folie_event.ledger.journal_frozen",
      `Le journal « ${current} » a déjà servi à un fichier : il ne change plus. Gardez ce code, ou voyez avec le cabinet.`,
    );
  }
}

/** Un code de journal déjà pris par une autre société. */
export class LedgerJournalTakenError extends BusinessError {
  constructor(code: string) {
    super(
      "folie_event.ledger.journal_taken",
      `Le journal « ${code} » est déjà celui d'une autre société : choisissez un code propre à celle-ci.`,
    );
  }
}

/** Un SIREN qui n'a pas neuf chiffres. */
export class InvalidLedgerSirenError extends DomainError {
  constructor(siren: string) {
    super(
      "folie_event.ledger.siren_invalid",
      `Le SIREN « ${siren} » n'a pas neuf chiffres : recopiez-le depuis la facture.`,
    );
  }
}

/** Le compte d'une société ne peut pas être un compte commun. */
export class BusinessAccountIsCommonError extends DomainError {
  constructor(code: string) {
    super(
      "folie_event.ledger.business_account_common",
      `« ${code} » est un compte commun du journal : donnez à cette société un code qui n'appartient qu'à elle.`,
    );
  }
}

/** Le compte d'une société est figé une fois posé : deux fichiers deviendraient incohérents. */
export class BusinessAccountAlreadyOpenError extends BusinessError {
  constructor(siren: string, code: string) {
    super(
      "folie_event.ledger.business_account_open",
      `La société au SIREN ${siren} a déjà le compte « ${code} », qui ne change plus : voyez avec le cabinet pour une correction à la main.`,
    );
  }
}

/** Un code de société déjà donné à une autre société. */
export class BusinessAccountCodeTakenError extends BusinessError {
  constructor(code: string) {
    super(
      "folie_event.ledger.business_account_taken",
      `Le compte « ${code} » est déjà celui d'une autre société : choisissez un autre code.`,
    );
  }
}

/** Aucun fichier vide : le cabinet n'aurait rien à importer. */
export class NothingToJournalError extends BusinessError {
  constructor(entityName: string) {
    super(
      "folie_event.ledger.nothing_to_export",
      `Aucune pièce de ${entityName} n'attend le journal : toutes sont déjà parties, ou retenues (voir leur raison dans la liste).`,
    );
  }
}

/** Pas de fichier sans réglages : les comptes ne s'inventent pas. */
export class LedgerSettingsMissingError extends BusinessError {
  constructor(entityName: string) {
    super(
      "folie_event.ledger.settings_missing",
      `Le journal de ${entityName} n'est pas réglé : posez son code et ses comptes dans les réglages du journal, puis générez le fichier.`,
    );
  }
}

/** Une pièce déjà partie, malgré le verrou : rien n'est écrit. */
export class LedgerPieceAlreadyExportedError extends BusinessError {
  constructor() {
    super(
      "folie_event.ledger.piece_already_exported",
      "Une pièce de ce fichier est déjà partie dans un autre, généré en même temps : rechargez la liste, puis générez à nouveau.",
    );
  }
}

/** La société est inconnue, ou la personne ne la gère pas : la même réponse. */
export class LedgerEntityNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.ledger.entity_not_found",
      "Cette société n'existe pas, ou vous ne la gérez pas : choisissez une société de votre liste.",
    );
  }
}

/** Un fichier inconnu, ou d'une société hors du mur. */
export class LedgerExportNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.ledger.export_not_found",
      "Ce fichier du journal n'existe pas, ou vous ne gérez pas sa société : rechargez la liste.",
    );
  }
}

/** Un jour de pièce mal formé : la date ne s'invente pas. */
export class LedgerDayUnreadableError extends TechnicalError {
  constructor(number: string, day: string) {
    super(
      "folie_event.ledger.day_unreadable",
      `La pièce ${number} porte le jour « ${day} », illisible : signalez-le à l'équipe technique, aucun fichier n'est produit.`,
    );
  }
}

/** `5.5` → `5,5`. */
export function frenchRate(ratePercent: number): string {
  return String(ratePercent).replace(".", ",");
}
