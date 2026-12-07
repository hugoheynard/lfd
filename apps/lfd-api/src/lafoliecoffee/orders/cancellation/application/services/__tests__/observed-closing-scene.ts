import { backorderAbandonmentScene } from "../../../../backorder/application/__tests__/backorder-abandonment-doubles.js";
import { FixedHandoverHistory } from "../../../../application/commands/__tests__/handover-history-double.js";
import { RecordingDurable } from "../../../../application/commands/__tests__/durable-doubles.js";
import {
  FixedCardAdoption,
  RecordingCardRefunds,
} from "../../../../application/commands/__tests__/refund-doubles.js";
import { RecordingRedemption } from "../../../../application/commands/__tests__/voucher-doubles.js";
import { VoucherRestitutionRefusal } from "../../../../application/services/voucher-restitution-refusal.js";
import { increaseCancellation } from "../../../../revision/application/commands/__tests__/card-increase-scene.js";
import type { OrderLiveStop } from "../../../../../../delivery/channels/commerce/index.js";
import type { UndeliveredSheetPreview } from "../../../../../../packing/channels/commerce/index.js";
import type { CardPaymentCancellation } from "../../../../../../payment/channels/requests/index.js";
import { OncePerIntent } from "../../../../../../platform/intent/once-per-intent.js";
import {
  InsideUnitOfWork,
  SealingIntentLedger,
} from "../../../../../../platform/intent/__tests__/sealing-intent-ledger.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import type { UndeliveredClosureOutcome } from "../../../../../../packing/channels/commerce/index.js";
import { OrderCancelledEvent } from "../../../domain/events/order-cancelled.event.js";
import type { CancellationSubject } from "../../../domain/ports/cancellation-subject.reader.js";
import type { ObservedClosureRequest } from "../../../domain/ports/observed-order-closure.js";
import type { DuplicateParty } from "../../../domain/services/observed-cancellation.js";
import {
  cancellationSubject,
  FixedInscriptions,
  FixedSubjects,
  RecordingNoteVoiding,
  ScriptedCancelGateway,
  ScriptedDesk,
  ScriptedEngagements,
  ScriptedPackingDesk,
  workshops,
} from "../../commands/__tests__/cancellation-doubles.js";
import { FixedCancellationSettings } from "../../commands/__tests__/customer-cancellation-doubles.js";
import { CancellationAllowanceGate } from "../cancellation-allowance-gate.js";
import { CancellationRefundRequester } from "../cancellation-refund-requester.js";
import { CancellationRule } from "../cancellation-rule.js";
import { ObservedCancellationJudge } from "../observed-cancellation-judge.js";
import { ObservedOrderClosing } from "../observed-order-closing.js";
import { OrderCancellation } from "../order-cancellation.service.js";
import {
  FixedLiveStop,
  FixedPackingPreview,
  FixedParties,
  ObservedCancellations,
  RecordingRoundDesk,
  RecordingRowsLock,
  ScriptedCaptured,
} from "./observed-cancellation-doubles.js";

/**
 * La scène de l'annulation constatée par son port : le noyau réel sur les
 * doubles de l'annulation, la garde du geste constaté sur les siens, et le
 * registre des intentions qui dit si le scellement a lieu dans la transaction.
 */

/** Recopié dans l'écriture, jamais comparé à l'horloge — exception étroite du §5. */
export const NOW = new Date("2026-10-12T15:00:00.000Z");
export const STAFF = "fiche-marie";
export const READY = cancellationSubject({ status: "ready" });
/** Recopié dans l'aperçu, jamais comparé à l'horloge. */
export const PACKED_AT = new Date("2026-10-13T06:40:00.000Z");
export const OPEN_SHEET: UndeliveredSheetPreview = {
  verdict: "closable",
  packedAt: null,
  goods: "returned_to_stock",
};

export interface Scene {
  readonly subject?: CancellationSubject;
  readonly underLock?: CancellationSubject;
  readonly stripe?: CardPaymentCancellation;
  readonly captured?: readonly number[];
  readonly parties?: readonly DuplicateParty[];
  readonly packing?: UndeliveredClosureOutcome;
  readonly packingPreview?: UndeliveredSheetPreview;
  readonly inscribed?: Readonly<Record<string, string>>;
  readonly liveStop?: OrderLiveStop | null;
}

export function scene(options: Scene = {}) {
  const trace: string[] = [];
  const subject = options.subject ?? READY;
  const rows = new ObservedCancellations(subject, trace, options.underLock ?? subject);
  const gateway = new ScriptedCancelGateway(options.stripe ?? { kind: "cancelled" }, trace);
  const durable = new RecordingDurable();
  const subjects = new FixedSubjects(subject);
  const engagements = new ScriptedEngagements({ kind: "free" }, trace);
  const rule = new CancellationRule(engagements);
  const cards = new RecordingCardRefunds(2_110, trace);
  const packing = new ScriptedPackingDesk("withdrawn", trace, options.packing ?? "withdrawn");
  const uow = new InsideUnitOfWork();
  const ledger = new SealingIntentLedger(() => uow.inside);
  const core = new OrderCancellation(
    subjects,
    rows,
    gateway,
    workshops(new ScriptedDesk("withdrawn_after_inscription", trace), packing),
    new RecordingRedemption(),
    new VoucherRestitutionRefusal(subjects, new FixedInscriptions(), rule),
    rule,
    new CancellationAllowanceGate(new FixedCancellationSettings()),
    engagements,
    new CancellationRefundRequester(cards, new FixedCardAdoption("pi_1", trace)),
    durable,
    new RecordingNoteVoiding(),
    uow,
    new FixedClock(NOW),
    new FixedHandoverHistory(),
    increaseCancellation(null, []).cancellation,
    backorderAbandonmentScene().abandonment,
  );
  const parties = new FixedParties(options.parties ?? []);
  const packingPreview = new FixedPackingPreview(options.packingPreview ?? OPEN_SHEET);
  const rounds = new RecordingRoundDesk(trace);
  const judge = new ObservedCancellationJudge(
    parties,
    new ScriptedCaptured(options.captured ?? [0], trace),
    rounds,
    new FixedLiveStop(options.liveStop ?? null),
    new RecordingRowsLock(trace),
  );
  const closing = new ObservedOrderClosing(
    subjects,
    rule,
    judge,
    new FixedInscriptions(options.inscribed ?? {}),
    packingPreview,
    core,
    new OncePerIntent(ledger, new FixedClock(NOW)),
  );
  return {
    closing,
    trace,
    rows,
    gateway,
    durable,
    ledger,
    packing,
    packingPreview,
    parties,
    rounds,
  };
}

/** Une carte non payée, avec son intention : `seen` tel que l'aperçu le donne. */
export function request(overrides: Partial<ObservedClosureRequest> = {}): ObservedClosureRequest {
  return {
    orderId: "ord_1",
    cause: "customer_absent",
    keptOrderId: null,
    reasonText: "Le client n'est pas venu, on ne la facture pas",
    staffUserId: STAFF,
    notifyCustomer: false,
    seen: { regime: "due", totalCents: 2_110, capturedCents: 0 },
    intent: { actorId: STAFF, key: "intent_1" },
    ...overrides,
  };
}

export function cancelledEventOf(durable: RecordingDurable): OrderCancelledEvent {
  const fact = durable.facts.find((candidate) => candidate.type === "order.cancelled");
  if (fact === undefined) {
    throw new TypeError("aucun fait order.cancelled");
  }
  return OrderCancelledEvent.fromPayload(fact.payload);
}
