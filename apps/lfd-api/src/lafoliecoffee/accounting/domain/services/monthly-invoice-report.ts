import type { SeparateOrder } from "./separate-invoices.js";

/**
 * Ce qu'un passage de la facture du mois a fait (E4) — la réponse du bouton
 * et ce que l'automatisme range. Ce qui est SIGNALÉ est aussi rangé en base
 * (`invoice_monthly_outcome`) : ce rapport n'en est que l'écho.
 */
export interface MonthlyInvoiceReport {
  /** ISO — la clôture de la période facturée (R3). */
  readonly periodClosesAt: string;
  /** ISO — sa clôture précédente réelle : la période est `[periodStartsAt, periodClosesAt[`. */
  readonly periodStartsAt: string;
  /** « du 1er au 30 septembre 2026 ». */
  readonly periodLabel: string;
  /** `issuedOn` après la période : émise en retard, au jour réel — jamais antidatée. */
  readonly issued: readonly {
    readonly payerCompanyId: string;
    readonly number: string;
    readonly issuedOn: string;
    /** La commande que cette facture porte à part ; absente : la facture habituelle. */
    readonly separateOrder?: SeparateOrder;
  }[];
  readonly blocked: readonly {
    readonly payerCompanyId: string;
    readonly message: string;
    /** Comme pour une facture émise. */
    readonly separateOrder?: SeparateOrder;
  }[];
  /** Payeurs déjà facturés pour cette période avant ce passage, laissés tels quels. */
  readonly alreadyInvoiced: number;
  /** Bons signalés non facturables, tous payeurs confondus. */
  readonly unbillableOrders: number;
  /**
   * Devis de période rangés par ce passage (P2 bis) : leurs groupes n'ont pas
   * de facture, ils attendent leur numéro d'engagement.
   */
  readonly quoted: number;
  /**
   * Les factures des paiements par carte regroupées de cette clôture
   * (`plan-facture-carte-regroupee.md`, § 3.4) — comptées à part : acquittées,
   * elles ne doivent rien et n'entrent pas dans le lot. Une clôture qui n'émet
   * qu'elles a pourtant émis.
   */
  readonly cardGrouped: CardGroupedReport;
}

/** Les factures carte regroupées d'un passage : émises, et payeurs signalés. */
export interface CardGroupedReport {
  readonly issued: readonly { readonly payerCompanyId: string; readonly number: string }[];
  readonly blocked: readonly { readonly payerCompanyId: string; readonly message: string }[];
}
