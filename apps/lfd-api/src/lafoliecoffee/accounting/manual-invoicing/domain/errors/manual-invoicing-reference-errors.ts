import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus du **référentiel de la facture libre** — activités et leurs
 * comptes datés, articles, acheteurs ponctuels, réglages
 * (`plan-facture-libre.md`, § 2.3, § 2.6 ter, § 2.8). Lus par la comptabilité
 * sans le code sous les yeux : chacun nomme la donnée et le geste de sortie.
 */

/** Une donnée saisie mal formée : intitulé vide, code ou compte hors forme, taux impossible. */
export class InvalidManualInvoicingReferenceError extends DomainError {
  constructor(subject: string, reason: string) {
    super(
      "accounting.manual_invoicing.invalid_reference",
      `Saisie refusée (${subject}) : ${reason}`,
    );
  }
}

/** Un compte de produit déjà daté du même jour, au même taux, pour la même activité. */
export class ActivityAccountAlreadyDatedError extends BusinessError {
  constructor(activity: string, ratePercent: number, effectiveFrom: string, account: string) {
    super(
      "accounting.activity.account_already_dated",
      `L'activité « ${activity} » a déjà un compte au taux de ${String(ratePercent)} % depuis le ${effectiveFrom} (${account}). Un compte daté ne se modifie pas : ajouter une version à une date ultérieure.`,
    );
  }
}

/** L'article est déjà archivé. */
export class ManualInvoiceArticleAlreadyArchivedError extends BusinessError {
  constructor(code: string) {
    super(
      "accounting.manual_invoice_article.already_archived",
      `L'article ${code} est déjà archivé : il n'est plus proposé à la saisie, rien à faire.`,
    );
  }
}

/** Le code article est déjà celui d'un autre article, archivé compris. */
export class ManualInvoiceArticleCodeTakenError extends BusinessError {
  constructor(code: string) {
    super(
      "accounting.manual_invoice_article.code_taken",
      `Le code article ${code} est déjà pris (un article archivé garde le sien) : choisir un autre code.`,
    );
  }
}
