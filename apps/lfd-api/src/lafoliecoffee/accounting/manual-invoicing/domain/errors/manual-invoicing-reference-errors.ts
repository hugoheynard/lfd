import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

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

/** Une version de compte datée d'avant aujourd'hui. */
export class ActivityAccountBackdatedError extends DomainError {
  constructor(activity: string, effectiveFrom: string, today: string) {
    super(
      "accounting.activity.account_backdated",
      `Le compte de l'activité « ${activity} » ne peut pas prendre effet le ${effectiveFrom} : une version ne s'antidate pas, un mois déjà exporté changerait. Choisir une date à partir d'aujourd'hui (${today}).`,
    );
  }
}

/** « À ranger » et « Hors circuits » ne sont pas des ventes : ni compte, ni article. */
export class ActivityWithoutAccountsError extends BusinessError {
  constructor(activity: string) {
    super(
      "accounting.activity.without_accounts",
      `« ${activity} » n'est pas une activité de vente : elle n'a ni compte ni article. Ouvrir une activité (Finance › Activités), puis lui donner son compte.`,
    );
  }
}

/** Le nom d'activité est déjà pris. */
export class AccountingActivityNameTakenError extends BusinessError {
  constructor(name: string) {
    super(
      "accounting.activity.name_taken",
      `Une activité s'appelle déjà « ${name} » : lui ajouter des comptes, ou choisir un autre nom.`,
    );
  }
}

/** L'article n'existe pas. */
export class ManualInvoiceArticleNotFoundError extends ResourceNotFoundError {
  constructor(articleId: string) {
    super(
      "accounting.manual_invoice_article.not_found",
      `L'article ${articleId} est introuvable : recharger la liste des articles.`,
    );
  }
}

/** Un article archivé ne se modifie pas. */
export class ManualInvoiceArticleArchivedError extends BusinessError {
  constructor(code: string) {
    super(
      "accounting.manual_invoice_article.archived",
      `L'article ${code} est archivé : le restaurer avant de le modifier.`,
    );
  }
}

/** L'article n'est pas archivé : rien à restaurer. */
export class ManualInvoiceArticleNotArchivedError extends BusinessError {
  constructor(code: string) {
    super(
      "accounting.manual_invoice_article.not_archived",
      `L'article ${code} est déjà proposé à la saisie : rien à restaurer.`,
    );
  }
}
