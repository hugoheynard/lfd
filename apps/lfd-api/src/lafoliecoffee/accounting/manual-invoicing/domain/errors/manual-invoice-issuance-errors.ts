import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus de **l'émission d'une facture libre** (`plan-facture-libre.md`,
 * § 2.4, § 2.5, § 2.8, § 2.10). Lus par la comptabilité sans le code sous
 * les yeux : chacun nomme le cas réel et le geste de sortie.
 */

/** L'activité choisie n'existe pas. */
export class ManualInvoiceActivityNotFoundError extends ResourceNotFoundError {
  constructor(activityId: string) {
    super(
      "accounting.manual_invoice.activity_not_found",
      `L'activité ${activityId} n'existe pas : choisir une activité dans la liste (Finance › Activités).`,
    );
  }
}

/** Le client choisi est absent de l'annuaire. */
export class ManualInvoiceCompanyNotFoundError extends ResourceNotFoundError {
  constructor(companyId: string) {
    super(
      "accounting.manual_invoice.company_not_found",
      `Le client ${companyId} est introuvable : le choisir à nouveau dans la liste, ou saisir l'acheteur sur place.`,
    );
  }
}

/** Un article inconnu, ou archivé depuis l'ouverture de la saisie. */
export class ManualInvoiceArticleUnavailableError extends BusinessError {
  constructor(articleId: string) {
    super(
      "accounting.manual_invoice.article_unavailable",
      `L'article ${articleId} n'est plus proposé (archivé ou inconnu) : retirer la ligne, ou la saisir sans article.`,
    );
  }
}

/** Une facture libre ne porte qu'une activité : une ligne d'article d'une autre est refusée. */
export class ManualInvoiceMixedActivitiesError extends BusinessError {
  constructor(articleCode: string, activityName: string) {
    super(
      "accounting.manual_invoice.mixed_activities",
      `L'article ${articleCode} relève d'une autre activité que « ${activityName} » : une facture libre n'a qu'une activité. Émettre une facture par activité.`,
    );
  }
}

/** Un acheteur dont la vente est déjà comptée : une facture libre à son nom sortirait de l'export. */
export class RetailBuyerInManualInvoiceError extends BusinessError {
  constructor(buyerName: string) {
    super(
      "accounting.manual_invoice.retail_buyer",
      `« ${buyerName} » est l'acheteur d'une commande de particulier, déjà comptée dans l'export comptable : une facture libre à son nom n'y entrerait pas. Saisir l'acheteur à nouveau pour cette facture.`,
    );
  }
}

/** « Au compte » est réservé à un client de l'annuaire. */
export class OnAccountWithoutCompanyError extends DomainError {
  constructor() {
    super(
      "accounting.manual_invoice.on_account_without_company",
      "« Au compte » se règle selon les conditions d'un client de l'annuaire : pour un acheteur saisi sur place, choisir le virement.",
    );
  }
}

/** Au compte sur un payeur au prélèvement : une facture sans bon n'entre pas dans un lot. */
export class OnAccountDirectDebitPayerError extends BusinessError {
  constructor(payerName: string) {
    super(
      "accounting.manual_invoice.on_account_direct_debit",
      `${payerName} règle au prélèvement, et une facture libre n'entre pas dans un lot de prélèvement : choisir le virement.`,
    );
  }
}

/** Un ponctuel « clients divers » alors que l'entité n'a pas réglé le code de ce compte. */
export class SundryCustomersCodeMissingError extends BusinessError {
  constructor(entityName: string) {
    super(
      "accounting.manual_invoice.sundry_customers_code_missing",
      `${entityName} n'a pas de code « clients divers » : le régler dans Comptabilité › Entités juridiques › Facture libre, ou donner à l'acheteur un code à lui.`,
    );
  }
}

/** Le nom de l'acheteur ne donne aucun code comptable. */
export class OneOffLedgerCodeUnproposableError extends BusinessError {
  constructor(name: string) {
    super(
      "accounting.manual_invoice.ledger_code_unproposable",
      `Le nom « ${name} » ne donne aucun code comptable (ni lettre ni chiffre latin) : choisir « clients divers ».`,
    );
  }
}

/** Une facture offerte ne porte ni remise ni frais : ses lignes sont remisées à 100 %. */
export class OfferedInvoiceAdjustmentError extends DomainError {
  constructor() {
    super(
      "accounting.manual_invoice.offered_with_adjustments",
      "Une facture offerte se remise entière à 100 % : retirer les remises, la livraison et les frais, ou choisir un autre moyen.",
    );
  }
}

/** Une ligne offerte sans prix : la remise de 100 % porte sur un prix brut positif. */
export class OfferedLineWithoutPriceError extends DomainError {
  constructor(line: string) {
    super(
      "accounting.manual_invoice.offered_line_without_price",
      `La ${line} n'a pas de prix : une facture offerte dit ce qu'elle offre. Saisir le prix unitaire HT.`,
    );
  }
}

/** Une échéance de virement antérieure au jour de la facture. */
export class ManualInvoiceDueBeforeIssueError extends DomainError {
  constructor(dueOn: string, issuedOn: string) {
    super(
      "accounting.manual_invoice.due_before_issue",
      `L'échéance du ${dueOn} précède la facture du ${issuedOn} : saisir une échéance au plus tôt le jour de la facture.`,
    );
  }
}

/** La pièce demandée n'est pas une facture libre (inconnue, de bons, ou un avoir). */
export class ManualInvoiceNotFoundError extends ResourceNotFoundError {
  constructor(invoiceId: string) {
    super(
      "accounting.manual_invoice.not_found",
      `La facture libre ${invoiceId} est introuvable : la rechercher dans la liste des factures libres (une facture de bons se lit dans la liste des factures).`,
    );
  }
}

/** L'acheteur ponctuel repris n'existe pas, ou a été saisi pour une autre société. */
export class OneOffBuyerNotFoundError extends ResourceNotFoundError {
  constructor(oneOffBuyerId: string) {
    super(
      "accounting.manual_invoice.one_off_buyer_not_found",
      `L'acheteur ponctuel ${oneOffBuyerId} est introuvable pour cette entité émettrice : le rechercher à nouveau, ou le saisir sur place.`,
    );
  }
}

/** Une société résiliée ou supprimée ne se tarife plus ; elle se facture encore. */
export class ClosedBuyerNotPriceableError extends BusinessError {
  constructor(companyId: string) {
    super(
      "accounting.manual_invoice.closed_buyer_not_priceable",
      `Le compte du client ${companyId} est fermé : ses prix ne se calculent plus. Saisir les lignes à la main.`,
    );
  }
}

/** L'acheteur ponctuel dont on demande les prix n'existe pas. */
export class BillableBuyerNotFoundError extends ResourceNotFoundError {
  constructor(oneOffBuyerId: string) {
    super(
      "accounting.manual_invoice.one_off_buyer_not_found",
      `L'acheteur ponctuel ${oneOffBuyerId} est introuvable : le rechercher à nouveau, ou le saisir sur place.`,
    );
  }
}
