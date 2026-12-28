import type { Prisma } from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import {
  LATE_PAYMENT_POLICIES,
  PAYMENT_METHODS,
  type LatePaymentPolicy,
  type PaymentMethod,
  type PaymentSettings,
} from "../domain/entities/event-payment.js";
import { VatRate } from "../domain/value-objects/vat-rate.js";

/** Les colonnes du paiement, telles que les portent `event` et `recurring_event`. */
export interface PaymentRow {
  readonly vatRatePercent: Prisma.Decimal | null;
  readonly holdMinutes: number;
  readonly latePaymentPolicy: string;
  readonly paymentMethods: readonly string[];
  readonly cardAccount: string | null;
}

/** Les colonnes du prix d'un tarif, telles que les portent `ticket_type` et `recurring_ticket_type`. */
export interface TicketPricingRow {
  readonly vatRatePercent: Prisma.Decimal | null;
  readonly floorCents: number | null;
  readonly ceilingCents: number | null;
  readonly hidden: boolean;
}

/** Un taux relu : il revalide, comme tout value object. */
export function readVatRate(value: Prisma.Decimal | null, table: string): VatRate | null {
  return value === null ? null : VatRate.of(value.toNumber(), `folie_event.${table}`);
}

export function readPayment(row: PaymentRow, table: string): PaymentSettings {
  const policy = LATE_PAYMENT_POLICIES.find((known) => known === row.latePaymentPolicy);
  if (policy === undefined) {
    throw new CorruptedRecordError(`folie_event.${table}.late_payment_policy`);
  }
  const methods = row.paymentMethods.map((value) => {
    const method = PAYMENT_METHODS.find((known) => known === value);
    if (method === undefined) {
      throw new CorruptedRecordError(`folie_event.${table}.payment_methods`);
    }
    return method;
  });
  return {
    vatRate: readVatRate(row.vatRatePercent, table),
    holdMinutes: row.holdMinutes,
    latePaymentPolicy: policy,
    paymentMethods: PAYMENT_METHODS.filter((method) => methods.includes(method)),
    cardAccount: row.cardAccount,
  };
}

/** Ce que les deux tables écrivent ; le taux en nombre, que `NUMERIC(5,2)` range tel quel. */
export function paymentColumns(payment: PaymentSettings): {
  readonly vatRatePercent: number | null;
  readonly holdMinutes: number;
  readonly latePaymentPolicy: LatePaymentPolicy;
  readonly paymentMethods: PaymentMethod[];
  readonly cardAccount: string | null;
} {
  return {
    vatRatePercent: payment.vatRate?.percent ?? null,
    holdMinutes: payment.holdMinutes,
    latePaymentPolicy: payment.latePaymentPolicy,
    paymentMethods: [...payment.paymentMethods],
    cardAccount: payment.cardAccount,
  };
}

/** Le taux d'un tarif en nombre ; le reste tel quel. */
export function ticketPricingColumns(type: {
  readonly vatRate: VatRate | null;
  readonly floorCents: number | null;
  readonly ceilingCents: number | null;
  readonly hidden: boolean;
}): {
  readonly vatRatePercent: number | null;
  readonly floorCents: number | null;
  readonly ceilingCents: number | null;
  readonly hidden: boolean;
} {
  const { vatRate, floorCents, ceilingCents, hidden } = type;
  return { vatRatePercent: vatRate?.percent ?? null, floorCents, ceilingCents, hidden };
}

export function readTicketPricing(row: TicketPricingRow, table: string) {
  const { floorCents, ceilingCents, hidden } = row;
  return { vatRate: readVatRate(row.vatRatePercent, table), floorCents, ceilingCents, hidden };
}
