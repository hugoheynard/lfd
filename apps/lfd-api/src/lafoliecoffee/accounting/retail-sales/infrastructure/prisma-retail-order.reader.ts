import { vatSharesSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  SETTLES_ON_NOTES_SELECT,
  settlesOnNotesOf,
} from "../../../delivery-notes/infrastructure/settles-on-notes.select.js";
import {
  offerMarkOf,
  settlementRegimeOf,
} from "../../../orders/domain/services/settlement-regime.js";
import { ttcByRateOf } from "../../../orders/infrastructure/order-money-columns.js";
import { RetailOrderReader } from "../domain/ports/retail-order.reader.js";
import type { RetailOrder, RetailOrderBilling } from "../domain/services/retail-order.js";
import { dayOfColumn } from "./retail-sale.mapper.js";

/** Le statut d'un bon de livraison remis (`delivery_note.status`). */
const HANDED_OVER = "handed_over";

const RETAIL_ORDER_SELECT = {
  id: true,
  orderNumber: true,
  createdAt: true,
  clientele: true,
  status: true,
  paymentStatus: true,
  totalCents: true,
  settlementVenue: true,
  offerNature: true,
  intendedSettlement: true,
  paidAt: true,
  billableTotalCents: true,
  billableVatShares: true,
  settledOn: true,
  ttcByRate: true,
  ...SETTLES_ON_NOTES_SELECT,
  deliveryNotes: {
    where: { status: HANDED_OVER },
    orderBy: { rank: "asc" },
    select: { rank: true, ttcByRate: true },
  },
} as const satisfies Prisma.OrderSelect;

type RetailOrderRow = Prisma.OrderGetPayload<{ select: typeof RETAIL_ORDER_SELECT }>;

/**
 * La commande et ses bons remis, sur ce qu'ils ont figé. Pas de mur tenant :
 * l'appelant est un abonné durable ou une route staff `b2b_accounting`, jamais
 * un client ; la clé est l'id de la commande.
 */
@Injectable()
export class PrismaRetailOrderReader extends RetailOrderReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async orderOf(orderId: string): Promise<RetailOrder | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: RETAIL_ORDER_SELECT,
    });
    return row === null ? null : retailOrderOf(row);
  }
}

function retailOrderOf(row: RetailOrderRow): RetailOrder {
  return {
    orderId: row.id,
    orderNumber: row.orderNumber,
    placedAt: row.createdAt,
    clientele: row.clientele,
    cancelled: row.status === "cancelled",
    regime: settlementRegimeOf(
      row.paymentStatus,
      row.totalCents,
      row.settlementVenue,
      offerMarkOf(row.offerNature),
      row.intendedSettlement,
    ),
    paidAt: row.paidAt,
    billing: billingOf(row),
    partial: settlesOnNotesOf(row),
    orderRates: ttcByRateOf(row.id, row.ttcByRate),
    notes: row.deliveryNotes.map((note) => ({
      rank: note.rank,
      rates: ttcByRateOf(row.id, note.ttcByRate),
    })),
  };
}

/** Le CHECK « tout ou rien » du solde tient le total et le jour ensemble. */
function billingOf(row: RetailOrderRow): RetailOrderBilling | null {
  if (row.billableTotalCents === null || row.settledOn === null) {
    return null;
  }
  const shares = vatSharesSchema.safeParse(row.billableVatShares);
  return {
    totalCents: row.billableTotalCents,
    vatShares: shares.success ? shares.data : null,
    settledOn: dayOfColumn(row.settledOn),
  };
}
