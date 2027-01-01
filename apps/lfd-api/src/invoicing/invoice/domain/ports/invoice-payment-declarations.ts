import type {
  InvoicePaymentDeclarationState,
  InvoiceUnpaidMotive,
} from "@lfd/backoffice-contracts";

/** Un geste « impayée / payée / retirée » du staff sur une pièce. */
export interface InvoicePaymentDeclaration {
  readonly id: string;
  readonly invoiceId: string;
  readonly state: InvoicePaymentDeclarationState;
  /** Seul un `unpaid` en porte un. */
  readonly reason: InvoiceUnpaidMotive | null;
  readonly staffId: string;
  readonly at: Date;
}

/**
 * Port d'ÉCRITURE des déclarations de règlement : un registre d'ajouts. On
 * n'écrit jamais l'état d'une pièce, on inscrit le geste ; `declaredStateOf` dit
 * ce qui vaut.
 */
export abstract class InvoicePaymentDeclarationLog {
  abstract record(declaration: InvoicePaymentDeclaration): Promise<void>;
}

/** Port de LECTURE des déclarations de règlement. */
export abstract class InvoicePaymentDeclarationsReader {
  /** Par pièce, la plus récente d'abord ; une pièce sans geste est absente. */
  abstract ofInvoices(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly Omit<InvoicePaymentDeclaration, "id" | "invoiceId">[]>>;
}
