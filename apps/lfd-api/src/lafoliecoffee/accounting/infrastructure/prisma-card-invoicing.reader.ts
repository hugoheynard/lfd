import { Injectable } from "@nestjs/common";

import {
  type CardSettlementPosition,
  CardSettlementReader,
} from "../../../payment/channels/requests/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { orderCardSubject } from "../../orders/application/services/order-card-subject.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import { CardInvoicingReader } from "../domain/ports/card-invoicing.reader.js";
import type { CardInvoiceCandidate } from "../domain/services/card-invoicing.js";
import { toFrozenInvoiceOrder } from "./frozen-invoice-order.mapper.js";
import {
  INVOICE_ORDER_FREE_DELIVERY_SELECT,
  freeDeliveryFieldOf,
} from "./invoice-order-free-delivery.columns.js";
import {
  BILLABLE_INVOICE_ORDER_SELECT,
  handedOverNoteNumbersOf,
  toBillableInvoiceOrder,
} from "./billable-invoice-order.mapper.js";

/** `AAAA-MM-JJ` — la longueur d'un jour ISO. */
const DAY_LENGTH = 10;

/**
 * Ce que lit la facture carte (E5a) : la commande, ce qu'elle a figé, et si
 * une 380 la porte déjà ; son argent — encaissé, remboursé, ajustements —
 * à la position du bloc `card-payment` (plan M2, §6.1, lot P1.c ; la relation
 * `Order.refunds` est retirée). `invoice_order` n'a pas de relation vers
 * `orders` (l'id est opaque) : lectures séparées.
 *
 * Pas de mur tenant : l'appelant est un abonné durable ou une route staff
 * `b2b_accounting`, jamais un client ; la clé est l'id de la commande.
 */
@Injectable()
export class PrismaCardInvoicingReader extends CardInvoicingReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cards: CardSettlementReader,
  ) {
    super();
  }

  async candidate(orderId: string): Promise<CardInvoiceCandidate | null> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        ...BILLABLE_INVOICE_ORDER_SELECT,
        ...INVOICE_ORDER_FREE_DELIVERY_SELECT,
        id: true,
        companyId: true,
        billedCompanyId: true,
        clientele: true,
        status: true,
        paymentStatus: true,
        paidAt: true,
        handedOverAt: true,
        receivedOn: true,
        settledOn: true,
        externalOrderNumber: true,
      },
    });
    if (order === null) {
      return null;
    }
    // Séquentiel, pas `Promise.all` : appelé sous une unité de travail, les deux
    // lectures partageraient le client de la transaction, que `pg` file en
    // silence (DeprecationWarning, retiré de pg@9) — cf. le blocage e2e du 2026-10-26.
    const invoiced = await this.prisma.invoiceOrder.count({
      where: { orderId, invoiceType: COMMERCIAL_INVOICE },
    });
    const follows = await this.followsOf(order.companyId);
    const [position] = await this.cards.positionOf([orderCardSubject(orderId)]);
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      companyId: order.companyId,
      billedCompanyId: order.billedCompanyId,
      placedAt: order.createdAt,
      clientele: order.clientele,
      cancelled: order.status === "cancelled",
      paymentStatus: order.paymentStatus,
      totalCents: order.totalCents,
      billableCents: order.billableTotalCents,
      paidAt: order.paidAt,
      handedOverAt: order.handedOverAt,
      // `@db.Date` : minuit UTC du jour, dont la date ISO EST le jour de Paris.
      receivedOn: order.receivedOn?.toISOString().slice(0, DAY_LENGTH) ?? null,
      settledOn: order.settledOn?.toISOString().slice(0, DAY_LENGTH) ?? null,
      invoiced: invoiced > 0,
      ...moneyOf(position),
      follows,
      // La facture carte porte le LIVRÉ (plan E9, lot F) : les montants
      // facturables du solde, lus sur la colonne brute ; sans solde, le verdict
      // attend (`awaiting_settlement`) et le mapper du livré n'est jamais
      // appelé — il lèverait `UnsettledPartialOrderError` sur une commande
      // décidée. Ce repli sur la commande ne sert jamais à émettre.
      frozen:
        order.billableTotalCents === null
          ? toFrozenInvoiceOrder(order)
          : toBillableInvoiceOrder(order),
      deliveryNoteNumbers: handedOverNoteNumbersOf(order),
      ...freeDeliveryFieldOf(order),
      ...(order.externalOrderNumber === null
        ? {}
        : { externalOrderNumber: order.externalOrderNumber }),
    };
  }

  /** Les périodes `billing` de la société — `billedPayerOf` n'en lit qu'une. */
  private async followsOf(companyId: string | null): Promise<CardInvoiceCandidate["follows"]> {
    if (companyId === null) {
      return [];
    }
    const rows = await this.prisma.companyFollow.findMany({
      where: { companyId, aspect: "billing" },
      select: {
        companyId: true,
        parentId: true,
        validFrom: true,
        validTo: true,
        parent: { select: { raisonSociale: true } },
      },
    });
    return rows.map((row) => ({
      companyId: row.companyId,
      payerId: row.parentId,
      payerName: row.parent.raisonSociale,
      validFrom: row.validFrom,
      validTo: row.validTo,
    }));
  }
}

/** L'argent de la commande, tel que la facture carte le juge (plan M2, §6.1). */
function moneyOf(
  position: CardSettlementPosition | undefined,
): Pick<
  CardInvoiceCandidate,
  | "chargedCents"
  | "refundedCents"
  | "adjustmentRefundedCents"
  | "adjustmentPending"
  | "adjustmentStopped"
> {
  const adjustments = (position?.openRequests ?? []).filter(
    (request) => request.nature === "adjustment",
  );
  return {
    chargedCents: position?.chargedCents ?? 0,
    refundedCents: position?.refundedCents ?? 0,
    adjustmentRefundedCents: position?.refundedByNature.adjustment ?? 0,
    adjustmentPending: adjustments.some(
      (request) => request.state === "to_issue" || request.state === "issued",
    ),
    adjustmentStopped: adjustments.some((request) => request.state === "stopped"),
  };
}
