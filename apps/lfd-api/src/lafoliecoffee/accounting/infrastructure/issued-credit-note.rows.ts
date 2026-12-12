import type { IssuedCreditNote } from "../domain/ports/issued-credit-notes.reader.js";
import { invoicePayerName } from "./invoice-payer-name.js";

/** La seule sorte d'acheteur dont `payerCompanyId` est l'id d'une société. */
const COMPANY_BUYER_KIND = "company";

/** Un avoir lu au canal de la facture, et les bons que `invoice_order` lui donne. */
export interface IssuedCreditNoteRow {
  readonly id?: string;
  readonly number: string;
  readonly issuedOn: Date;
  readonly payerCompanyId: string;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly orders: readonly { readonly orderNumber: string }[];
  /** `company` par défaut ; un acheteur ponctuel se nomme par son `buyer` figé. */
  readonly buyerKind?: string;
  readonly buyer?: unknown;
}

/**
 * Ligne → avoir. `issued_on` est un `DATE` : son jour UTC est le jour écrit.
 * L'avoir d'un acheteur ponctuel porte le nom figé sur la pièce : aucune
 * société ne le nommera (`plan-facture-libre.md`, § 2.12 quater).
 */
export function issuedCreditNoteOf(row: IssuedCreditNoteRow): IssuedCreditNote {
  const oneOff = row.buyerKind !== undefined && row.buyerKind !== COMPANY_BUYER_KIND;
  return {
    ...(oneOff ? { oneOffBuyerName: invoicePayerName(row.id ?? row.number, row.buyer) } : {}),
    number: row.number,
    issuedOn: row.issuedOn.toISOString().slice(0, 10),
    payerCompanyId: row.payerCompanyId,
    totalHtCents: row.totalHtCents,
    totalVatCents: row.totalVatCents,
    totalTtcCents: row.totalTtcCents,
    orderNumbers: row.orders.map((order) => order.orderNumber),
  };
}
