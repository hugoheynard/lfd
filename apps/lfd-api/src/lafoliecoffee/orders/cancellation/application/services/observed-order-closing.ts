import type { ObservedCancellationCause } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { UndeliveredClosurePreviewReader } from "../../../../../packing/channels/commerce/index.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { OrderInscriptionReader } from "../../../../../production/channels/commerce/index.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import { ObservedClosureRefusedError } from "../../domain/errors/observed-cancellation-errors.js";
import {
  CancellationSubjectReader,
  type CancellationSubject,
} from "../../domain/ports/cancellation-subject.reader.js";
import {
  ObservedOrderClosure,
  type ObservedClosurePreview,
  type ObservedClosureRequest,
} from "../../domain/ports/observed-order-closure.js";
import { OBSERVED } from "../../domain/services/cancellation-allowance.js";
import {
  observedTargetOf,
  observedWorkshopOf,
  type ObservedCancellationTarget,
  type ObservedGoods,
  type ObservedWorkshop,
} from "../../domain/services/observed-cancellation.js";
import { CancellationReason } from "../../domain/value-objects/cancellation-reason.js";
import { CancellationRule } from "./cancellation-rule.js";
import { ObservedCancellationJudge } from "./observed-cancellation-judge.js";
import { OrderCancellation } from "./order-cancellation.service.js";
import { goesThroughWorkshop } from "../../../domain/value-objects/order-supply.js";

/** Nom stable du geste au registre des intentions. */
export const CLOSE_UNDELIVERED_ORDER_GESTURE = "orders.close-undelivered";

/**
 * L'implémentation de {@link ObservedOrderClosure} : l'aperçu interroge la
 * règle, la garde du doublon et le colisage sans rien écrire ; le
 * geste est le noyau de l'annulation sous l'autorisation `observed`, scellé
 * par l'intention que l'appelant fournit (`OncePerIntent.runSealed`).
 */
@Injectable()
export class ObservedOrderClosing extends ObservedOrderClosure {
  constructor(
    private readonly subjects: CancellationSubjectReader,
    private readonly rule: CancellationRule,
    private readonly judge: ObservedCancellationJudge,
    private readonly inscriptions: OrderInscriptionReader,
    private readonly packing: UndeliveredClosurePreviewReader,
    private readonly cancellation: OrderCancellation,
    private readonly intents: OncePerIntent,
  ) {
    super();
  }

  async preview(
    orderId: string,
    cause: ObservedCancellationCause,
    keptOrderId: string | null,
  ): Promise<ObservedClosurePreview> {
    const target = observedTargetOf(cause, keptOrderId);
    const subject = await this.subjects.find(orderId);
    if (subject === null) {
      throw new OrderNotFoundError(orderId);
    }
    try {
      const regime = await this.rule.regimeOf(subject, OBSERVED);
      await this.judge.ensureDuplicate(orderId, target);
      const workshops = await this.workshopsOf(subject);
      return {
        kind: "closable",
        outcome: await this.judge.outcomeOf(subject, regime),
        workshop: workshops.workshop,
        goods: workshops.goods,
      };
    } catch (refusal) {
      if (refusal instanceof BusinessError) {
        return { kind: "refused", code: refusal.code, message: refusal.message };
      }
      throw refusal;
    }
  }

  async close(request: ObservedClosureRequest): Promise<void> {
    const target = observedTargetOf(request.cause, request.keptOrderId);
    const reason = CancellationReason.of(request.reasonText);
    await this.intents.runSealed(
      {
        actorId: request.intent.actorId,
        key: request.intent.key,
        gesture: CLOSE_UNDELIVERED_ORDER_GESTURE,
        subject: intentSubject(
          request.orderId,
          target,
          reason.value,
          request.staffUserId,
          request.notifyCustomer,
          request.seen,
        ),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.cancel(request, target, reason, () => seal(undefined)),
    );
  }

  private cancel(
    request: ObservedClosureRequest,
    target: ObservedCancellationTarget,
    reason: CancellationReason,
    seal: () => Promise<void>,
  ): Promise<void> {
    return this.cancellation.cancelObserved(
      request.orderId,
      {
        actor: { kind: "staff", staffUserId: request.staffUserId },
        reasonText: reason.value,
        reasonCode: null,
        policy: null,
      },
      {
        cause: target.cause,
        keptOrderId: target.keptOrderId,
        notifyCustomer: request.notifyCustomer,
        steps: this.judge.stepsFor(
          request.orderId,
          target,
          request.seen,
          request.staffUserId,
          seal,
        ),
      },
    );
  }

  /** Le refus du colisage est-il levé par le constat lui-même ? */
  private async annulled(
    subject: CancellationSubject,
    sheet: { readonly verdict: string },
  ): Promise<boolean> {
    return (
      sheet.verdict === "delivery_bin_loaded" &&
      (await this.judge.roundSettledByObservation(subject.orderId))
    );
  }

  /**
   * Jusqu'où la commande est allée dans les ateliers, ce que deviendrait sa
   * marchandise, et si le colisage la lâcherait — lus sans écriture, par
   * l'inscription au fournil et l'aperçu du colisage. Le refus du colisage ne
   * vaut que pour une commande inscrite : sans inscription, le geste ne
   * l'appelle pas (`OrderWorkshopWithdrawal`). Une commande de vitrine, ou
   * sans jour, n'a rien au colisage : rien n'y est mis de côté.
   *
   * Un bac hors de portée ne refuse pas quand le constat range lui-même la
   * tournée (partie, ou jamais partie d'un jour passé) : le geste décharge ou
   * clôt avant le colisage.
   *
   * @throws {ObservedClosureRefusedError} un bac hors de portée, l'ancien poste.
   */
  private async workshopsOf(
    subject: CancellationSubject,
  ): Promise<{ readonly workshop: ObservedWorkshop; readonly goods: ObservedGoods }> {
    if (subject.serviceDay === null || !goesThroughWorkshop(subject.supply)) {
      return { workshop: observedWorkshopOf(false, null), goods: "returned_to_stock" };
    }
    const inscribed = (await this.inscriptions.inscribedDayOf(subject.orderId)) !== null;
    const sheet = await this.packing.previewOf(subject.serviceDay, subject.orderId);
    if (inscribed && sheet.verdict !== "closable" && !(await this.annulled(subject, sheet))) {
      throw new ObservedClosureRefusedError(subject.orderId, { kind: sheet.verdict });
    }
    return { workshop: observedWorkshopOf(inscribed, sheet.packedAt), goods: sheet.goods };
  }
}
