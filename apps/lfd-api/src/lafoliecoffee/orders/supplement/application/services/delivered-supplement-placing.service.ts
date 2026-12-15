import { Injectable } from "@nestjs/common";

import { DeliveredSupplementSeenChangedError } from "../../domain/errors/delivered-supplement-errors.js";
import type { DeliveredSupplementPlaced } from "../../domain/ports/delivered-supplement.desk.js";
import {
  DeliveredSupplementPlacing,
  type PreparedSupplement,
  type SupplementPlacingRequest,
  type SupplementQuote,
} from "../../domain/ports/delivered-supplement-placing.js";
import type { SupplementRequestLine } from "../../domain/services/supplement-basis.js";
import type { LineGesture } from "../../../domain/services/price-line.js";
import type { SupplementOutcome } from "../../domain/services/supplement-outcome.js";
import { DeliveredSupplementJudge } from "./delivered-supplement-judge.js";
import { DeliveredSupplementWriting } from "./delivered-supplement-writing.js";
import { basisOf } from "./supplement-pricing-basis.js";

/**
 * L'implémentation de {@link DeliveredSupplementPlacing} : le juge et
 * l'écriture du complément, sans verrou ni intention à eux — c'est
 * l'appelant (le remplacement) qui tient l'unité, le verrou de l'origine et
 * l'intention. Le guichet du complément (`DeliveredSupplementDesking`) garde
 * sa propre orchestration.
 */
@Injectable()
export class DeliveredSupplementPlacingService extends DeliveredSupplementPlacing {
  constructor(
    private readonly judge: DeliveredSupplementJudge,
    private readonly writing: DeliveredSupplementWriting,
  ) {
    super();
  }

  async quote(
    originOrderId: string,
    lines: readonly SupplementRequestLine[],
    staffUserId: string,
    gestures: ReadonlyMap<string, LineGesture> = new Map(),
  ): Promise<SupplementQuote> {
    const judged = await this.judge.examine(originOrderId);
    const priced = await this.judge.price(judged, lines, staffUserId, gestures);
    return {
      originOrderId,
      lines,
      staffUserId,
      pricing: priced.pricing,
      basis: basisOf(judged, lines, gestures.size > 0),
      pricedAsOf: priced.pricedAsOf,
      pricedToday: priced.fellBackToToday,
      gestures,
    };
  }

  async prepareLocked(quote: SupplementQuote): Promise<PreparedSupplement> {
    const judged = await this.judge.examine(quote.originOrderId);
    if (basisOf(judged, quote.lines, quote.gestures.size > 0) !== quote.basis) {
      throw new DeliveredSupplementSeenChangedError(judged.record.orderNumber);
    }
    this.judge.ensureVatRatesHold(judged, quote.pricing);
    return {
      record: judged.record,
      handedOverAt: judged.handedOverAt,
      receivedOn: judged.receivedOn,
      origin: judged.origin,
      draft: { placedByStaffId: quote.staffUserId, pricing: quote.pricing },
      pricedAsOf: quote.pricedAsOf,
      pricedToday: quote.pricedToday,
    };
  }

  placeLocked(
    prepared: PreparedSupplement,
    outcome: SupplementOutcome,
    request: SupplementPlacingRequest,
  ): Promise<DeliveredSupplementPlaced> {
    return this.writing.write(prepared, outcome, request, request.substitution, request.kind);
  }
}
