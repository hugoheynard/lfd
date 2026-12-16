import type { Supplier } from "../../../supplier/domain/entities/supplier.js";
import type { InvoiceGapKind } from "../services/invoice-gaps.js";
import type { SupplierInvoiceLine } from "./invoice-line.js";

export const SUPPLIER_INVOICE_STATUSES = ["draft", "validated", "cancelled", "reversed"] as const;
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

export const STATUS_WORDS: Readonly<Record<SupplierInvoiceStatus, string>> = {
  draft: "en brouillon",
  validated: "validée",
  cancelled: "annulée",
  reversed: "contre-passée",
};

export interface SupplierInvoiceSnapshot {
  readonly id: string;
  readonly supplierId: string;
  readonly number: string;
  /** Le jour que porte la facture, `AAAA-MM-JJ`. */
  readonly issuedOn: string;
  readonly currencyCode: string;
  readonly status: SupplierInvoiceStatus;
  readonly draftedAt: Date;
  readonly validatedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly reversedAt: Date | null;
  /** Pourquoi elle est contre-passée ; `null` sinon. */
  readonly reversalReason: string | null;
  readonly lines: readonly SupplierInvoiceLine[];
}

export interface SupplierInvoiceDraft {
  readonly id: string;
  readonly supplier: Supplier;
  readonly number: string;
  readonly issuedOn: string;
  readonly currencyCode: string;
  /** Le jour de Paris du geste. */
  readonly today: string;
  readonly draftedAt: Date;
}

/** Un écart qu'on accepte : lequel, sur combien de pièces on l'a lu, et pourquoi. */
export interface GapAcceptance {
  readonly kind: InvoiceGapKind;
  readonly pieces: number;
  readonly reason: string;
  readonly at: Date;
}

/** Une facture validée sur un article de commande, vue d'une contre-passation. */
export interface ValidatedInvoiceLine {
  readonly invoiceId: string;
  readonly number: string;
  readonly validatedAt: Date;
  readonly orderItemId: string;
  /** Les pièces déjà facturées quand elle s'est validée : ce qui la range après une autre. */
  readonly invoicedBefore: number;
}

export interface InvoiceReversal {
  readonly reason: string;
  readonly at: Date;
  /** Les factures validées sur les mêmes articles, lues sous le verrou des commandes. */
  readonly validatedLines: readonly ValidatedInvoiceLine[];
}
