import { Injectable } from "@nestjs/common";

import { OrderLiveStopReader } from "../../../../../delivery/channels/commerce/index.js";
import { OrderRowsLock } from "../../../../accounting/domain/ports/order-rows-lock.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import {
  ObservedClosureRefusedError,
  ObservedSeenChangedError,
} from "../../domain/errors/observed-cancellation-errors.js";
import { CapturedCardReader } from "../../domain/ports/captured-card.reader.js";
import type { CancellationSubject } from "../../domain/ports/cancellation-subject.reader.js";
import { DuplicatePartyReader } from "../../domain/ports/duplicate-party.reader.js";
import {
  duplicateBlockOf,
  observedCancellationOutcomeOf,
  sameSeen,
  type ObservedCancellationOutcome,
  type ObservedCancellationSeen,
  type ObservedCancellationTarget,
} from "../../domain/services/observed-cancellation.js";
import type { CancellableRegime } from "../../domain/services/order-cancellation.js";
import type { ObservedCancellationSteps } from "./observed-cancellation-steps.js";

/**
 * **Les règles du geste constaté**, partagées par l'aperçu (sans verrou) et
 * par le geste (hors verrou, puis sous verrou) — `plan-pointage-avant-facture.md`,
 * § 30 B2, S3 : l'issue et `seen` par UNE fonction pure, la garde du doublon,
 * l'arrêt vivant. Elles disent donc la même chose aux deux moments.
 */
@Injectable()
export class ObservedCancellationJudge {
  constructor(
    private readonly parties: DuplicatePartyReader,
    private readonly captured: CapturedCardReader,
    private readonly stops: OrderLiveStopReader,
    private readonly rows: OrderRowsLock,
  ) {}

  /** L'issue, sous le régime que la règle a tranché — `seen` compris. */
  async outcomeOf(
    subject: CancellationSubject,
    regime: CancellableRegime,
  ): Promise<ObservedCancellationOutcome> {
    return observedCancellationOutcomeOf({
      regime,
      totalCents: subject.totalCents,
      capturedCents: await this.captured.capturedCentsOf(subject.orderId),
      refundableCents: subject.refunds.refundableCents,
      carriesVoucher: subject.loyaltyVoucherId !== null,
    });
  }

  /** @throws {ObservedSeenChangedError} la commande n'est plus celle que l'auteur a vue. */
  async ensureSeen(
    subject: CancellationSubject,
    regime: CancellableRegime,
    seen: ObservedCancellationSeen,
    cardClosed: boolean,
  ): Promise<void> {
    const outcome = await this.outcomeOf(subject, regime);
    if (!sameSeen(seen, outcome.seen)) {
      throw new ObservedSeenChangedError(subject.orderId, cardClosed);
    }
  }

  /** @throws {ObservedClosureRefusedError} un arrêt vivant porte la commande. */
  async ensureNoLiveStop(orderId: string): Promise<void> {
    const stop = await this.stops.liveStopOf(orderId);
    if (stop !== null) {
      throw new ObservedClosureRefusedError(orderId, {
        kind: "live_stop",
        vehicleName: stop.vehicleName,
        serviceDay: stop.serviceDay,
        departed: stop.departed,
      });
    }
  }

  /** @throws {ObservedClosureRefusedError} la garde du doublon refuse. */
  async ensureDuplicate(orderId: string, target: ObservedCancellationTarget): Promise<void> {
    if (target.keptOrderId === null) {
      return;
    }
    const keptOrderId = target.keptOrderId;
    const parties = await this.parties.partiesOf([orderId, keptOrderId]);
    const cancelled = parties.find((party) => party.orderId === orderId);
    if (cancelled === undefined) {
      throw new OrderNotFoundError(orderId);
    }
    const kept = parties.find((party) => party.orderId === keptOrderId) ?? null;
    const block = duplicateBlockOf(cancelled, keptOrderId, kept);
    if (block !== null) {
      throw new ObservedClosureRefusedError(orderId, block);
    }
  }

  /**
   * Les étapes que le noyau appelle pour CE geste (§ 30 B2, S3) : `seen`
   * avant Stripe ; les deux lignes `orders` par ordre d'identifiant ; puis,
   * sous ces verrous, `seen`, le doublon et l'arrêt vivant — avant toute
   * écriture ; l'intention scellée dans la transaction.
   */
  stepsFor(
    orderId: string,
    target: ObservedCancellationTarget,
    seen: ObservedCancellationSeen,
    seal: () => Promise<void>,
  ): ObservedCancellationSteps {
    const rows = target.keptOrderId === null ? [orderId] : [orderId, target.keptOrderId];
    return {
      beforeIntent: (subject, regime) => this.ensureSeen(subject, regime, seen, false),
      lockFirst: () => this.rows.lockAll(rows),
      underLock: async (locked, regime, intentClosed) => {
        await this.ensureSeen(locked, regime, seen, intentClosed);
        await this.ensureDuplicate(locked.orderId, target);
        await this.ensureNoLiveStop(locked.orderId);
      },
      sealWithin: seal,
    };
  }
}
