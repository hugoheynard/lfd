import { Injectable } from "@nestjs/common";

import {
  ObservedOrderRoundDesk,
  OrderLiveStopReader,
} from "../../../../../delivery/channels/commerce/index.js";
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
 * par le geste (hors verrou, puis sous verrou) — `le-pointage-et-les-rattrapages.md` B2, S3 : l'issue et `seen` par UNE fonction pure, la garde du doublon.
 * Elles disent donc la même chose aux deux moments.
 *
 * Une tournée ne refuse pas le constat : il dit ce qui s'est passé, et prévient
 * la livraison sous le verrou de la commande (`ObservedOrderRoundDesk`), qui
 * range elle-même la tournée — avant le colisage, qui relit alors les bacs.
 */
@Injectable()
export class ObservedCancellationJudge {
  constructor(
    private readonly parties: DuplicatePartyReader,
    private readonly captured: CapturedCardReader,
    private readonly rounds: ObservedOrderRoundDesk,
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

  /**
   * Le constat rangerait-il lui-même la tournée de la commande — partie, ou
   * jamais partie d'un jour passé ? Alors le guichet de la livraison clôt ou
   * retire l'arrêt AVANT le colisage, et un bac encore chargé ne le retient
   * pas : l'aperçu ne doit pas annoncer ce refus. La règle est celle de la
   * livraison, lue telle qu'elle la publie.
   */
  async roundSettledByObservation(orderId: string): Promise<boolean> {
    return (await this.stops.liveStopOf(orderId))?.settledByObservation === true;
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
   * sous ces verrous, `seen` et le doublon, enfin la livraison prévenue au nom
   * de `staffUserId` — avant le colisage ; l'intention scellée dans la
   * transaction.
   */
  stepsFor(
    orderId: string,
    target: ObservedCancellationTarget,
    seen: ObservedCancellationSeen,
    staffUserId: string,
    seal: () => Promise<void>,
  ): ObservedCancellationSteps {
    const rows = target.keptOrderId === null ? [orderId] : [orderId, target.keptOrderId];
    return {
      beforeIntent: (subject, regime) => this.ensureSeen(subject, regime, seen, false),
      lockFirst: () => this.rows.lockAll(rows),
      underLock: async (locked, regime, intentClosed) => {
        await this.ensureSeen(locked, regime, seen, intentClosed);
        await this.ensureDuplicate(locked.orderId, target);
        await this.rounds.observe({
          orderId: locked.orderId,
          observation: "cancelled",
          staffUserId,
        });
      },
      sealWithin: seal,
    };
  }
}
