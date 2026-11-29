import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  OncePerIntent,
  readIntentString,
  type IntentCodec,
} from "../../../../../platform/intent/once-per-intent.js";
import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { OrderLock } from "../../../domain/ports/order-lock.js";
import { DeliveredSupplementSeenChangedError } from "../../domain/errors/delivered-supplement-errors.js";
import {
  DeliveredSupplementDesk,
  type DeliveredSupplementPlaced,
  type DeliveredSupplementPreview,
  type DeliveredSupplementRequest,
} from "../../domain/ports/delivered-supplement.desk.js";
import {
  tierQuantitiesOf,
  type SupplementRequestLine,
} from "../../domain/services/supplement-basis.js";
import { sameSupplementSeen } from "../../domain/services/supplement-outcome.js";
import { DeliveredSupplementJudge, type JudgedOrigin } from "./delivered-supplement-judge.js";
import { DeliveredSupplementWriting } from "./delivered-supplement-writing.js";

/** Nom stable du geste au registre des intentions. */
export const RECORD_SUPPLEMENT_GESTURE = "orders.record-delivered-supplement";

/** Le complément créé se range et se relit : un rejeu rend le même, sans le refaire. */
const SUPPLEMENT_PLACED_REPLAY: IntentCodec<DeliveredSupplementPlaced> = {
  write: (placed) => ({
    supplementOrderId: placed.supplementOrderId,
    supplementOrderNumber: placed.supplementOrderNumber,
  }),
  read: (record, gesture) => ({
    supplementOrderId: readIntentString(record, "supplementOrderId", gesture),
    supplementOrderNumber: readIntentString(record, "supplementOrderNumber", gesture),
  }),
};

/**
 * L'implémentation de {@link DeliveredSupplementDesk}
 * (`plan-pointage-avant-facture.md`, § 35, « L'ordre de P7 ») : l'aperçu juge
 * sans verrou ni écriture ; le geste, scellé par l'intention que l'appelant
 * fournit, juge, tarife au jour de la passation de l'origine, compose en
 * mémoire et compare `seen` HORS de toute unité — une différence refuse sans
 * rien toucher —, puis, dans une seule unité : le verrou de l'origine,
 * l'origine relue et rejugée, le complément recomposé sur le même panier
 * chiffré, `seen` jugé de nouveau, et les écritures.
 */
@Injectable()
export class DeliveredSupplementDesking extends DeliveredSupplementDesk {
  constructor(
    private readonly judge: DeliveredSupplementJudge,
    private readonly writing: DeliveredSupplementWriting,
    private readonly lock: OrderLock,
    private readonly intents: OncePerIntent,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  async preview(
    originOrderId: string,
    lines: readonly SupplementRequestLine[],
  ): Promise<DeliveredSupplementPreview> {
    const judged = await this.judge.examine(originOrderId).catch(refusedOrThrown);
    if ("kind" in judged) {
      return judged;
    }
    try {
      // L'auteur n'est pas connu à l'aperçu : il ne change ni le prix ni le total.
      const priced = await this.judge.price(judged, lines, PREVIEW_STAFF);
      const outcome = this.judge.compose(judged, priced, PREVIEW_STAFF);
      return {
        kind: "possible",
        seen: outcome.seen,
        originOrderNumber: judged.record.orderNumber,
        receivedOn: judged.receivedOn,
        pricedAsOf: judged.record.placedAt,
        lines: outcome.lines,
        discountCents: outcome.discountCents,
      };
    } catch (error) {
      return refusedOrThrown(error);
    }
  }

  close(request: DeliveredSupplementRequest): Promise<DeliveredSupplementPlaced> {
    return this.intents.runSealed(
      {
        actorId: request.intent.actorId,
        key: request.intent.key,
        gesture: RECORD_SUPPLEMENT_GESTURE,
        subject: intentSubject(
          request.originOrderId,
          request.lines,
          request.reasonCode,
          request.reason,
          request.staffUserId,
          request.proposalId,
          request.seen,
        ),
      },
      SUPPLEMENT_PLACED_REPLAY,
      (seal) => this.record(request, seal),
    );
  }

  private async record(
    request: DeliveredSupplementRequest,
    seal: (placed: DeliveredSupplementPlaced) => Promise<void>,
  ): Promise<DeliveredSupplementPlaced> {
    const before = await this.judge.examine(request.originOrderId);
    const priced = await this.judge.price(before, request.lines, request.staffUserId);
    if (
      !sameSupplementSeen(
        this.judge.compose(before, priced, request.staffUserId).seen,
        request.seen,
      )
    ) {
      throw new DeliveredSupplementSeenChangedError(before.record.orderNumber);
    }
    return this.uow.run(async () => {
      await this.lock.lock(request.originOrderId);
      const locked = await this.judge.examine(request.originOrderId);
      if (basisOf(locked, request.lines) !== basisOf(before, request.lines)) {
        throw new DeliveredSupplementSeenChangedError(locked.record.orderNumber);
      }
      const outcome = this.judge.compose(locked, priced, request.staffUserId);
      if (!sameSupplementSeen(outcome.seen, request.seen)) {
        throw new DeliveredSupplementSeenChangedError(locked.record.orderNumber);
      }
      const placed = await this.writing.write(locked, outcome, request);
      await seal(placed);
      return placed;
    });
  }
}

/** La fiche d'un aperçu : la saisie de l'équipe exige un auteur, qui ne change rien au prix. */
const PREVIEW_STAFF = "preview";

/**
 * **Ce sur quoi le prix a été chiffré**, relu sous le verrou : l'instant de la
 * passation, le payeur et la journée, le palier de chaque article, les
 * remises de l'origine. S'il a bougé entre le chiffrage et le verrou (un bon
 * corrigé entre-temps), le panier chiffré ne vaut plus : refus.
 */
function basisOf(judged: JudgedOrigin, lines: readonly SupplementRequestLine[]): string {
  const { record, origin } = judged;
  return JSON.stringify({
    placedAt: record.placedAt.toISOString(),
    payer: origin.billedCompanyId,
    day: origin.requestedDeliveryDate.toISOString(),
    tiers: [...tierQuantitiesOf(judged.note.lines, lines)],
    discounts: record.discounts,
  });
}

/** Un refus du métier devient l'aperçu d'un refus ; le reste remonte. */
function refusedOrThrown(error: unknown): { kind: "refused"; code: string; message: string } {
  if (error instanceof BusinessError) {
    return { kind: "refused", code: error.code, message: error.message };
  }
  throw error;
}
