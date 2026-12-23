import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Un code hors de la forme `CLAFOLIEDOUCE`, ou trop long. */
export class InvalidLedgerCodeError extends DomainError {
  constructor(readonly raw: string) {
    super(
      "accounting.ledger_account.invalid_code",
      `Code comptable « ${raw} » invalide : il s'écrit C puis des majuscules sans accent et des chiffres, sans espace, avec un rang facultatif (CLECHALET-2). Corriger la ligne, puis valider à nouveau.`,
    );
  }
}

/** Le compte commun des ventes aux particuliers n'est celui d'aucun client. */
export class ReservedLedgerCodeError extends BusinessError {
  constructor(readonly ledgerCode: string) {
    super(
      "accounting.ledger_account.reserved_code",
      `Le code ${ledgerCode} est réservé aux ventes aux particuliers dans l'export comptable. Rien n'a été enregistré : choisir un autre code.`,
    );
  }
}

/** Deux clients ne partagent pas un code : leurs comptes se mêleraient. */
export class LedgerCodeTakenError extends BusinessError {
  constructor(
    readonly ledgerCode: string,
    readonly holderName: string,
  ) {
    super(
      "accounting.ledger_account.code_taken",
      `Le code ${ledgerCode} est déjà celui de « ${holderName} ». Aucun code n'a été figé : en choisir un autre, par exemple avec un rang (-2).`,
    );
  }
}

/** Le code d'un client est figé : une seconde validation n'en pose pas un autre. */
export class PayerAlreadyHasLedgerCodeError extends BusinessError {
  constructor(
    readonly payerName: string,
    readonly ledgerCode: string,
  ) {
    super(
      "accounting.ledger_account.already_assigned",
      `« ${payerName} » a déjà le code ${ledgerCode}, qui ne change plus. Aucun nouveau code n'a été figé : recharger la page, puis valider les clients restants.`,
    );
  }
}

/** Un code ne se pose qu'à un client facturé : c'est sa facture qui le nomme. */
export class PayerNeverInvoicedError extends BusinessError {
  constructor(readonly payerCompanyId: string) {
    super(
      "accounting.ledger_account.never_invoiced",
      `Le client ${payerCompanyId} n'a aucune facture : il n'a pas besoin de code comptable. Aucun code n'a été figé : recharger la page.`,
    );
  }
}
