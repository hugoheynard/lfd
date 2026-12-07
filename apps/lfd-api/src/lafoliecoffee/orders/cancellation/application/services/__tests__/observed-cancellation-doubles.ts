import {
  ObservedOrderRoundDesk,
  OrderLiveStopReader,
  type ObservedOrder,
  type OrderLiveStop,
  type ObservedOrderRoundOutcome,
} from "../../../../../../delivery/channels/commerce/index.js";
import {
  UndeliveredClosurePreviewReader,
  type UndeliveredSheetPreview,
} from "../../../../../../packing/channels/commerce/index.js";
import { OrderRowsLock } from "../../../../../accounting/domain/ports/order-rows-lock.js";
import { CapturedCardReader } from "../../../domain/ports/captured-card.reader.js";
import type { CancellationSubject } from "../../../domain/ports/cancellation-subject.reader.js";
import { DuplicatePartyReader } from "../../../domain/ports/duplicate-party.reader.js";
import {
  OrderCancellationRepository,
  type CancellationRecord,
} from "../../../domain/ports/order-cancellation.repository.js";
import type { CancellationAllowance } from "../../../domain/services/cancellation-allowance.js";
import type { DuplicateParty } from "../../../domain/services/observed-cancellation.js";

/**
 * Doubles de l'annulation constatée, écrits à la main en héritant des ports —
 * jamais `jest.fn()`. Ils partagent la `trace` des doubles de l'annulation,
 * pour éprouver l'ORDRE : `seen` avant Stripe, les deux verrous avant la
 * commande, les gardes avant toute écriture.
 */

/** La ligne `orders` en mémoire, avec le `where` de l'adaptateur sous `observed`. */
export class ObservedCancellations extends OrderCancellationRepository {
  readonly records: CancellationRecord[] = [];

  constructor(
    public current: CancellationSubject,
    private readonly trace: string[],
    /** Ce que le verrou relit, s'il diffère du premier regard (une commande révisée entre-temps). */
    private readonly underLock: CancellationSubject = current,
  ) {
    super();
  }

  lock(orderId: string): Promise<CancellationSubject | null> {
    this.trace.push(`lock:${orderId}`);
    return Promise.resolve(this.current.status === "cancelled" ? this.current : this.underLock);
  }

  cancel(
    orderId: string,
    record: CancellationRecord,
    allowance: CancellationAllowance,
  ): Promise<boolean> {
    this.trace.push(`cancel:${orderId}`);
    const reachable =
      allowance.allowance === "observed"
        ? ["placed", "confirmed", "in_production", "ready"].includes(this.underLock.status)
        : this.underLock.status === "placed";
    if (!reachable) {
      return Promise.resolve(false);
    }
    this.records.push(record);
    this.current = { ...this.underLock, status: "cancelled", cancelledAt: record.cancelledAt };
    return Promise.resolve(true);
  }
}

/** Les commandes d'un doublon, données d'avance. */
export class FixedParties extends DuplicatePartyReader {
  readonly reads: (readonly string[])[] = [];

  constructor(private readonly parties: readonly DuplicateParty[]) {
    super();
  }

  partiesOf(orderIds: readonly string[]): Promise<readonly DuplicateParty[]> {
    this.reads.push(orderIds);
    return Promise.resolve(this.parties.filter((party) => orderIds.includes(party.orderId)));
  }
}

/** L'encaissé par carte : une valeur par lecture, la dernière répétée. */
export class ScriptedCaptured extends CapturedCardReader {
  private reads = 0;

  constructor(
    private readonly values: readonly number[],
    private readonly trace: string[],
  ) {
    super();
  }

  capturedCentsOf(orderId: string): Promise<number> {
    this.trace.push(`captured:${orderId}`);
    const value = this.values[Math.min(this.reads, this.values.length - 1)] ?? 0;
    this.reads += 1;
    return Promise.resolve(value);
  }
}

/** L'arrêt vivant de la commande, donné d'avance. */
export class FixedLiveStop extends OrderLiveStopReader {
  constructor(private readonly stop: OrderLiveStop | null) {
    super();
  }

  liveStopOf(): Promise<OrderLiveStop | null> {
    return Promise.resolve(this.stop);
  }
}

/** Le guichet de la livraison : il trace le constat reçu, et rend l'issue donnée d'avance. */
export class RecordingRoundDesk extends ObservedOrderRoundDesk {
  readonly observed: ObservedOrder[] = [];

  constructor(
    private readonly trace: string[],
    private readonly outcome: ObservedOrderRoundOutcome = { kind: "none" },
  ) {
    super();
  }

  observe(observed: ObservedOrder): Promise<ObservedOrderRoundOutcome> {
    this.trace.push(`rounds:${observed.observation}:${observed.orderId}`);
    this.observed.push(observed);
    return Promise.resolve(this.outcome);
  }
}

/** Le verrou des lignes `orders` : il trace ce qu'on lui demande, dans l'ordre reçu. */
export class RecordingRowsLock extends OrderRowsLock {
  constructor(private readonly trace: string[]) {
    super();
  }

  lockAll(orderIds: readonly string[]): Promise<void> {
    this.trace.push(`rows:${orderIds.join(",")}`);
    return Promise.resolve();
  }
}

/** L'aperçu du colisage, donné d'avance. */
export class FixedPackingPreview extends UndeliveredClosurePreviewReader {
  readonly asked: string[] = [];

  constructor(private readonly preview: UndeliveredSheetPreview) {
    super();
  }

  previewOf(serviceDay: string, orderId: string): Promise<UndeliveredSheetPreview> {
    this.asked.push(`${serviceDay}:${orderId}`);
    return Promise.resolve(this.preview);
  }
}
