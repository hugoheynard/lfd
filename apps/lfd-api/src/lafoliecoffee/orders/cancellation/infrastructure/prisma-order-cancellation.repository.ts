import { Injectable } from "@nestjs/common";

import { OrderStatus, PaymentStatus } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CancellationSubject } from "../domain/ports/cancellation-subject.reader.js";
import type { CancellationAllowance } from "../domain/services/cancellation-allowance.js";
import {
  OrderCancellationRepository,
  type CancellationRecord,
} from "../domain/ports/order-cancellation.repository.js";
import { CANCELLATION_SUBJECT_SELECT, toCancellationSubject } from "./cancellation-subject.row.js";
import { OrderCardRefundReadings } from "../../infrastructure/order-card-refund-readings.js";

/** Une carte non encaissée : en attente, ou refusée et encore reprenable. */
const DUE: readonly PaymentStatus[] = [PaymentStatus.pending, PaymentStatus.failed];
/** Une carte encaissée — rendue en entier ou non (lot C4). */
const PAID: readonly PaymentStatus[] = [PaymentStatus.paid, PaymentStatus.refunded];

/**
 * Les statuts que le `where` laisse franchir : `placed` ; `confirmed` en plus
 * quand l'autorisation va jusqu'au colisage (plan A1, § 1 point 5) — jamais
 * `ready`, même si un `markReady` passe entre le guichet et l'écriture ; et,
 * sous `observed`, `in_production` et `ready` aussi : une commande prête qui
 * ne partira jamais (`plan-pointage-avant-facture.md`, § 30 S1). Aucun statut
 * de retrait, sous aucune autorisation.
 */
function cancellableStatusesUnder(allowance: CancellationAllowance): OrderStatus[] {
  switch (allowance.allowance) {
    case "before_inscription":
      return [OrderStatus.placed];
    case "before_packing":
      return [OrderStatus.placed, OrderStatus.confirmed];
    case "observed":
      return [
        OrderStatus.placed,
        OrderStatus.confirmed,
        OrderStatus.in_production,
        OrderStatus.ready,
      ];
  }
}

/**
 * L'adaptateur de l'annulation staff. Par le client ROUTÉ : dans l'unité de
 * travail du handler, où le guichet du fournil écrit aussi.
 *
 * Pas de mur tenant ICI : la route staff voit toutes les commandes, et
 * l'annulation par un client (lot C6) applique son mur AVANT d'entrer dans le
 * noyau (`CancelOrderByCustomerHandler`, C6.2), sur la commande lue par son id.
 */
@Injectable()
export class PrismaOrderCancellationRepository extends OrderCancellationRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly refunds: OrderCardRefundReadings,
  ) {
    super();
  }

  async lock(orderId: string): Promise<CancellationSubject | null> {
    // Le verrou d'abord, la lecture ensuite : sous `FOR UPDATE`, un second
    // clic attend le premier, puis lit `cancelled` (C3.4 ter, étape 1).
    const locked = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "public"."orders"
      WHERE "id" = ${orderId}
      FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    const row = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      select: CANCELLATION_SUBJECT_SELECT,
    });
    // Sous le verrou de la ligne `orders` : la position relue ici est celle
    // que `card-payment` ne peut plus changer avant la fin (§3.6).
    return toCancellationSubject(row, await this.refunds.positionOf(orderId));
  }

  async cancel(
    orderId: string,
    record: CancellationRecord,
    allowance: CancellationAllowance,
  ): Promise<boolean> {
    const status = { in: cancellableStatusesUnder(allowance) };
    const stamp = {
      status: OrderStatus.cancelled,
      cancelledAt: record.cancelledAt,
      cancelledBy: record.cancelledBy,
      cancellationReason: record.reason,
      // Lot C6 : qui a annulé. Le CHECK de la base tient le reste (S4).
      cancelledByKind: record.customer?.kind ?? "staff",
      cancelledByUserId: record.customer?.userId ?? null,
      cancellationReasonCode: record.customer?.reasonCode ?? null,
      // L'annulation constatée : la cause et la jumelle, avec le statut (CHECK).
      cancellationObservedCause: record.observed?.cause ?? null,
      cancellationKeptOrderId: record.observed?.keptOrderId ?? null,
    };
    // Deux écritures exclusives par leur `where`, comme `markAbandoned` : le
    // règlement d'une carte non payée tombe aussi (`failed`), le total nul
    // garde le sien (`not_required`). `status: placed` dans les deux (plus
    // `confirmed` sous `before_packing`, plan A1) : une commande déjà annulée
    // — par le balayage, par un autre membre de l'équipe — ou prête ne
    // franchit pas.
    const card = await this.prisma.order.updateMany({
      where: { id: orderId, status, paymentStatus: { in: [...DUE] } },
      data: { ...stamp, paymentStatus: PaymentStatus.failed },
    });
    if (card.count === 1) {
      return true;
    }
    const free = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        status,
        paymentStatus: PaymentStatus.not_required,
        totalCents: 0,
      },
      data: stamp,
    });
    if (free.count === 1) {
      return true;
    }
    // Lot C5 : au compte. Règlement inchangé (`not_required`), comme le total
    // nul ; disjointe des deux autres par son `where`. La règle comptable
    // (facturée, engagée) est relue sous le verrou par le handler.
    const account = await this.prisma.order.updateMany({
      where: {
        id: orderId,
        status,
        paymentStatus: PaymentStatus.not_required,
        totalCents: { gt: 0 },
      },
      data: stamp,
    });
    if (account.count === 1) {
      return true;
    }
    // Lot C4 : payée par carte. Règlement INCHANGÉ — c'est le carnet qui le
    // fera passer `refunded` quand Stripe aura rendu l'argent (C4.6).
    const paid = await this.prisma.order.updateMany({
      where: { id: orderId, status, paymentStatus: { in: [...PAID] } },
      data: stamp,
    });
    return paid.count === 1;
  }
}
