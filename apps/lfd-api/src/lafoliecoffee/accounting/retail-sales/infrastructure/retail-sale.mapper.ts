import { orderRatesAmountsSchema } from "@lfd/contracts";

import type { Prisma } from "../../../../platform/database/client/client.js";
import {
  RetailSale,
  type RetailSaleMovement,
  type RetailSaleMovementKind,
} from "../domain/entities/retail-sale.js";
import { RetailSaleUnreadableError } from "../domain/errors/retail-sale-errors.js";
import { RetailSaleAmounts } from "../domain/value-objects/retail-sale-amounts.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/** Une colonne `date` relue : minuit UTC du jour, dont la date ISO EST ce jour. */
export function dayOfColumn(value: Date): string {
  return value.toISOString().slice(0, DAY_LENGTH);
}

/** Un jour → la colonne `date`. */
export function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

export const RETAIL_SALE_INCLUDE = {
  // L'ordre d'écriture : l'identifiant (ULID) départage un même instant.
  movements: { orderBy: [{ recordedAt: "asc" }, { id: "asc" }] },
} as const satisfies Prisma.RetailSaleInclude;

type RetailSaleRow = Prisma.RetailSaleGetPayload<{ include: typeof RETAIL_SALE_INCLUDE }>;
type MovementRow = RetailSaleRow["movements"][number];

/** @throws {RetailSaleUnreadableError} une colonne à la forme inconnue. */
export function retailSaleOf(row: RetailSaleRow): RetailSale {
  return RetailSale.fromState(
    {
      id: row.id,
      orderId: row.orderId,
      orderNumber: row.orderNumber,
      legalEntityId: row.legalEntityId,
      settledOn: dayOfColumn(row.settledOn),
      amounts: amountsOf(row.id, row.amountsByRate),
      paymentAccounts: row.paymentAccounts,
      absorbedRefundIds: row.absorbedRefundIds,
      recordedAt: row.recordedAt,
      ...(row.recordedByStaffId === null ? {} : { recordedByStaffId: row.recordedByStaffId }),
    },
    row.movements.map(movementOf),
  );
}

export function retailSaleColumns(sale: RetailSale): Prisma.RetailSaleUncheckedCreateInput {
  const state = sale.toState();
  return {
    id: state.id,
    orderId: state.orderId,
    orderNumber: state.orderNumber,
    legalEntityId: state.legalEntityId,
    settledOn: dayColumn(state.settledOn),
    ...amountColumns(state.amounts),
    paymentAccounts: [...state.paymentAccounts],
    absorbedRefundIds: [...state.absorbedRefundIds],
    recordedAt: state.recordedAt,
    recordedByStaffId: state.recordedByStaffId ?? null,
  };
}

export function movementColumns(
  retailSaleId: string,
  movement: RetailSaleMovement,
): Prisma.RetailSaleMovementCreateManyInput {
  return {
    id: movement.id,
    retailSaleId,
    refundId: movement.refundId,
    kind: movement.kind,
    ...amountColumns(movement.amounts),
    paymentAccount: movement.paymentAccount,
    recordedAt: movement.recordedAt,
  };
}

/** @throws {RetailSaleUnreadableError} une colonne à la forme inconnue. */
export function movementOf(row: MovementRow): RetailSaleMovement {
  return {
    id: row.id,
    refundId: row.refundId,
    kind: kindOf(row),
    amounts: amountsOf(row.retailSaleId, row.amountsByRate),
    paymentAccount: row.paymentAccount,
    recordedAt: row.recordedAt,
  };
}

function kindOf(row: MovementRow): RetailSaleMovementKind {
  if (row.kind !== "refund" && row.kind !== "cancellation") {
    throw new RetailSaleUnreadableError(row.retailSaleId);
  }
  return row.kind;
}

function amountsOf(saleId: string, value: Prisma.JsonValue): RetailSaleAmounts {
  const parsed = orderRatesAmountsSchema.safeParse(value);
  if (!parsed.success) {
    throw new RetailSaleUnreadableError(saleId);
  }
  return RetailSaleAmounts.of(parsed.data);
}

function amountColumns(amounts: RetailSaleAmounts) {
  return {
    htCents: amounts.htCents,
    vatCents: amounts.vatCents,
    ttcCents: amounts.ttcCents,
    amountsByRate: amounts.rates.map((part) => ({ ...part })),
  };
}
