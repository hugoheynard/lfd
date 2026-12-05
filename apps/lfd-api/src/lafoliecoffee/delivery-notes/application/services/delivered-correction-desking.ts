import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { OrderNotFoundError } from "../../../orders/domain/errors/order-errors.js";
import {
  OrderProgressForDeliveryNote,
  OrdersToReconcileDeliveryNotes,
} from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import { DeliveredCorrectionSeenChangedError } from "../../domain/errors/delivered-correction-errors.js";
import {
  DeliveredCorrectionDesk,
  type DeliveredCorrectionPreview,
  type DeliveredCorrectionRequest,
} from "../../domain/ports/delivered-correction.desk.js";
import { sameDeliveredSeen } from "../../domain/services/delivered-correction-outcome.js";
import { withoutMoneyValueChangeOf } from "../../domain/services/without-money-value.js";
import { DeliveredCorrectionJudge } from "./delivered-correction-judge.js";
import { DeliveredCorrectionWriting } from "./delivered-correction-writing.js";

/** Nom stable du geste au registre des intentions. */
export const CORRECT_DELIVERED_GESTURE = "delivery-notes.correct-delivered";

/**
 * L'implémentation de {@link DeliveredCorrectionDesk} : l'aperçu juge sans
 * verrou ni écriture ; le geste verrouille la commande, rejuge, compare `seen`
 * et écrit, dans une seule unité de travail, scellée par l'intention que
 * l'appelant fournit (`OncePerIntent.runSealed`).
 */
@Injectable()
export class DeliveredCorrectionDesking extends DeliveredCorrectionDesk {
  constructor(
    private readonly orders: OrderProgressForDeliveryNote,
    private readonly locks: OrdersToReconcileDeliveryNotes,
    private readonly judge: DeliveredCorrectionJudge,
    private readonly writing: DeliveredCorrectionWriting,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  async preview(
    orderId: string,
    departing: readonly DepartingQuantity[],
  ): Promise<DeliveredCorrectionPreview> {
    const order = await this.orders.progressOf(orderId);
    if (order === null) {
      throw new OrderNotFoundError(orderId);
    }
    try {
      const { note, outcome, regime } = await this.judge.judge(order, departing);
      return {
        kind: "correctable",
        noteNumber: note.number,
        seen: {
          billableBeforeCents: outcome.billableBeforeCents,
          billableAfterCents: outcome.billableAfterCents,
        },
        lines: outcome.lines,
        withoutMoney: withoutMoneyValueChangeOf(regime, outcome),
      };
    } catch (refusal) {
      if (refusal instanceof BusinessError) {
        return { kind: "refused", code: refusal.code, message: refusal.message };
      }
      throw refusal;
    }
  }

  close(request: DeliveredCorrectionRequest): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: request.intent.actorId,
        key: request.intent.key,
        gesture: CORRECT_DELIVERED_GESTURE,
        subject: intentSubject(
          request.orderId,
          request.departing,
          request.reasonCode,
          request.reason,
          request.staffUserId,
          request.proposalId,
          request.seen,
        ),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.correct(request, () => seal(undefined)),
    );
  }

  private correct(request: DeliveredCorrectionRequest, seal: () => Promise<void>): Promise<void> {
    return this.uow.run(async () => {
      const order = await this.locks.lockProgressOf(request.orderId);
      if (order === null) {
        throw new OrderNotFoundError(request.orderId);
      }
      const judged = await this.judge.judge(order, request.departing);
      if (!sameDeliveredSeen(judged.outcome, request.seen)) {
        throw new DeliveredCorrectionSeenChangedError(order.orderNumber);
      }
      await this.writing.write(judged, request);
      await seal();
    });
  }
}
