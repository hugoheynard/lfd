import type { InvoiceBudgetCommitment } from "../../../../invoicing/channels/body/index.js";

/** Ce que la facture du mois retient d'un payeur. */
export interface MonthlyInvoiceOutcomeKey {
  readonly legalEntityId: string;
  /** La clôture de la période facturée (R3) — avec l'entité, le payeur et le mandat, la clé. */
  readonly periodClosesAt: Date;
  /**
   * Le début de la période DU PAYEUR — sa clôture précédente réelle (M4a).
   * Rangé pour que la facture dise sa vraie période sans la recalculer.
   */
  readonly periodStartsAt: Date;
  readonly payerCompanyId: string;
  readonly payerName: string;
  /**
   * Le mandat effectif de la facture (E4b : une facture par payeur ET par
   * mandat) ; `null` pour celle des bons sans mandat. Avec le payeur et la
   * clôture, la clé de l'issue.
   */
  readonly mandateId: string | null;
  /** Sa RUM, pour que l'écran nomme le mandat d'un payeur signalé. */
  readonly mandateReference: string | null;
  /**
   * L'engagement budgétaire de la facture (P2, E4′) ; `null` sans engagement.
   * Avec le payeur, la clôture et le mandat, la clé de l'issue.
   */
  readonly budgetCommitment: InvoiceBudgetCommitment | null;
  /** La commande que la facture porte à part, dans la clé aussi ; absente : la facture habituelle. */
  readonly separateOrderId?: string;
  /** Les références des bons signalés non facturables. */
  readonly unbillableOrders: readonly string[];
  readonly at: Date;
}

/**
 * **L'issue de la facture du mois, par payeur, mandat, engagement et commande
 * à part** : émise ou signalée. Rien n'est avalé — un refus est RANGÉ, l'écran le lit.
 *
 * La base tient qu'une issue émise ne redevient jamais signalée
 * (`invoice_monthly_outcome_final`) : un rejeu ne défait rien.
 */
export abstract class MonthlyInvoiceOutcomes {
  /** Dans la transaction de l'émission : la facture et son issue partent ensemble. */
  abstract recordIssued(key: MonthlyInvoiceOutcomeKey, invoiceId: string): Promise<void>;

  /**
   * Le refus en clair ; remplace un refus antérieur de la même clôture. Rend
   * `false` quand rien n'a changé — le même refus déjà rangé, ou une issue
   * déjà émise : l'appelant ne le rejournalise pas.
   */
  abstract recordBlocked(key: MonthlyInvoiceOutcomeKey, message: string): Promise<boolean>;
}
