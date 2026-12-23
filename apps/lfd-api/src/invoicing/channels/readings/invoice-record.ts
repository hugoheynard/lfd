/**
 * **Une pièce émise, telle que le bloc la garde** — la tête (`InvoiceHeader`)
 * et le corps figé entier (`InvoiceRecord`).
 *
 * Les colonnes JSON (`buyer`, `seller`, `lines`…) sortent telles qu'elles
 * sont écrites : la forme du corps et sa relecture stricte restent, jusqu'au
 * déménagement de l'agrégat, au code qui l'émet (`le-bloc-invoicing.md`,
 * § 9, B6). Les jours (`DATE`) sortent à minuit UTC, comme Prisma les rend.
 */
export interface InvoiceHeader {
  readonly id: string;
  readonly number: string;
  /** `380` facture, `381` avoir. */
  readonly type: string;
  readonly legalEntityId: string;
  /**
   * L'application qui a vendu la pièce (`lafoliecoffee`) — opaque pour le
   * bloc ; un avoir porte celle de la facture qu'il corrige.
   */
  readonly issuingApplication: string;
  /**
   * `company` | `one_off_business` | `one_off_person` : où relire
   * `payerCompanyId`, qui n'est l'id d'une société que pour `company`.
   */
  readonly buyerKind: string;
  /** Le payeur légal, identifiant opaque (`buyer.companyId`). */
  readonly payerCompanyId: string;
  readonly issuedOn: Date;
  readonly dueOn: Date | null;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly prepaidCents: number | null;
  /** L'arrondi (BT-114), 0 hors facture acquittée : reste dû = TTC + arrondi − déjà payé. */
  readonly roundingCents: number;
  readonly paidOn: Date | null;
  /** La facture qu'un avoir corrige ; `null` pour une facture. */
  readonly correctsInvoiceId: string | null;
  /** Le nombre d'avoirs qui corrigent cette pièce. */
  readonly creditNoteCount: number;
  readonly buyer: unknown;
  readonly paymentMeans: unknown;
  /**
   * Rien à payer : une facture à total nul, sans échéance ni moyen. Se lit
   * AVANT `paymentMeans` et `dueOn` — un moyen absent n'est pas un
   * prélèvement, une échéance absente n'est pas un avoir.
   */
  readonly nothingDue: boolean;
  readonly budgetCommitmentNumber: string | null;
  readonly budgetCommitmentServiceCode: string | null;
  readonly documentKey: string | null;
}

/** Une pièce citée (BT-13, BT-16), à son rang. */
export interface InvoiceReferenceRecord {
  readonly position: number;
  readonly reference: string;
  readonly buyerReference: string | null;
  readonly receivedOn: Date | null;
  readonly pretaxCents: number | null;
  readonly despatchAdviceNumbers: readonly string[];
  readonly freeDelivery: unknown;
}

/** La pièce entière : tête, corps figé, pièces citées et numéro de la pièce corrigée. */
export interface InvoiceRecord extends InvoiceHeader {
  readonly invoicePrefix: string;
  readonly year: number;
  readonly rank: number;
  readonly seller: unknown;
  readonly mentions: unknown;
  readonly lines: unknown;
  readonly vatBreakdown: unknown;
  readonly deliveryAddress: unknown;
  /** La période du payeur, premier et dernier jour inclus ; `null` sans période. */
  readonly billingPeriodStart: Date | null;
  readonly billingPeriodEnd: Date | null;
  readonly bodyVersion: number;
  readonly documentSha256: string | null;
  readonly correctedInvoiceNumber: string | null;
  readonly references: readonly InvoiceReferenceRecord[];
}
