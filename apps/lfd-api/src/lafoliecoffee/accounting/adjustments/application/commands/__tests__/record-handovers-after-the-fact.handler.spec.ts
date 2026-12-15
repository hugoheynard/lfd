import { HeldAfterCommit } from "../../../../../../platform/database/__tests__/held-after-commit.js";
import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { BackgroundWork } from "../../../../../../platform/events/background-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { GestureInFlightError } from "../../../../../../platform/intent/intent-errors.js";
import {
  BusinessError,
  TechnicalError,
} from "../../../../../../platform/shared/errors/app-error.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  StaffAuthorDirectory,
  StaffAuthors,
} from "../../../../../../staff/directory/domain/staff-author-directory.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../../staff/notifications/domain/ports/staff-notifier.js";
import {
  ObservedOrderRoundDesk,
  type ObservedOrderRoundOutcome,
} from "../../../../../../delivery/channels/commerce/index.js";
import {
  HandoverAdjustmentDesk,
  type HandoverAdjustmentDeclaration,
  type RecordedHandoverAdjustment,
} from "../../../../../../handover/channels/commerce/index.js";
import type { AccountingAdjustment } from "../../../domain/entities/accounting-adjustment.js";
import {
  AdjustmentReasonInvalidError,
  HandoverBatchInvalidError,
} from "../../../domain/errors/adjustment-errors.js";
import { AccountingAdjustmentLedger } from "../../../domain/ports/accounting-adjustment.ledger.js";
import { MemoryPointages, StepRowsLock } from "../../__tests__/pointage-doubles.js";
import { AdjustmentBell } from "../../services/adjustment-bell.js";
import { HandoverAfterTheFactRecorder } from "../../services/handover-after-the-fact-recorder.js";
import { PointageFall } from "../../services/pointage-fall.js";
import { RecordHandoversAfterTheFactCommand } from "../record-handovers-after-the-fact.command.js";
import {
  HANDOVER_LANES,
  orderIntentKey,
  RecordHandoversAfterTheFactHandler,
} from "../record-handovers-after-the-fact.handler.js";

/**
 * « Enregistrer le retrait » en lot : chaque commande pour elle seule, rendue
 * dans l'ordre reçu ; les refus de la règle se rangent, les pannes remontent ; une
 * notice pour l'appel. Instants comparés entre eux seulement.
 */
const NOW = new Date(1_900_000_000_000);
const STAFF = "fiche-compta";
const BATCH_KEY = "0b7c1f0e-6a52-4f7e-9d3a-1f2e3d4c5b6a";

class AlreadyHandedOver extends BusinessError {
  constructor() {
    super("handover.refused", "Cette commande a déjà été retirée.");
  }
}

class DatabaseDown extends TechnicalError {
  constructor() {
    super("test.database_down", "La base ne répond pas.");
  }
}

/** Le guichet du retrait : une erreur à lever par commande, sinon il grave. */
class ScriptedDesk extends HandoverAdjustmentDesk {
  readonly calls: string[] = [];
  readonly failures = new Map<string, () => Error>();

  recordAfterTheFact(
    orderId: string,
    _staffUserId: string,
    declaration: HandoverAdjustmentDeclaration,
  ): Promise<RecordedHandoverAdjustment> {
    this.calls.push(orderId);
    const failure = this.failures.get(orderId);
    if (failure !== undefined) {
      return Promise.reject(failure());
    }
    return Promise.resolve({
      reference: `REF-${orderId}`,
      handedOverAt: declaration.handedOverAt ?? NOW,
    });
  }
}

class QuietRounds extends ObservedOrderRoundDesk {
  observe(): Promise<ObservedOrderRoundOutcome> {
    return Promise.resolve({ kind: "none" });
  }
}

class RecordingLedger extends AccountingAdjustmentLedger {
  readonly recorded: AccountingAdjustment[] = [];

  record(adjustment: AccountingAdjustment): Promise<void> {
    this.recorded.push(adjustment);
    return Promise.resolve();
  }
}

class RecordingNotifier extends StaffNotifier {
  readonly notices: StaffNotice[] = [];

  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

class NoAuthor extends StaffAuthorDirectory {
  identify(): Promise<StaffAuthors> {
    return Promise.resolve(new StaffAuthors(new Map()));
  }
}

function scene() {
  const desk = new ScriptedDesk();
  const ledger = new RecordingLedger();
  const notifier = new RecordingNotifier();
  const afterCommit = new HeldAfterCommit();
  const clock = new FixedClock(NOW);
  const bell = new AdjustmentBell(notifier, new NoAuthor(), afterCommit, new BackgroundWork());
  const recorder = new HandoverAfterTheFactRecorder(
    desk,
    new QuietRounds(),
    ledger,
    bell,
    new PointageFall(
      new MemoryPointages(),
      new StepRowsLock({ log: [] }),
      new RecordingPublisher(),
    ),
    new FixedIdGenerator("adj"),
    clock,
    new DirectUnitOfWork(),
  );
  const handler = new RecordHandoversAfterTheFactHandler(recorder, inMemoryIntents(), bell, clock);
  return { desk, ledger, notifier, afterCommit, handler };
}

function command(
  orderIds: readonly string[],
  overrides: Partial<{ reasonCode: "other" | "scan_missed"; reasonText: string }> = {},
): RecordHandoversAfterTheFactCommand {
  return new RecordHandoversAfterTheFactCommand(
    orderIds,
    STAFF,
    BATCH_KEY,
    overrides.reasonCode ?? "scan_missed",
    overrides.reasonText ?? "",
    null,
  );
}

describe("RecordHandoversAfterTheFactHandler", () => {
  it("rend le sort de chaque commande dans l'ordre reçu : les bonnes enregistrées, la refusée avec sa phrase", async () => {
    const { handler, desk, ledger } = scene();
    desk.failures.set("ord_b", () => new AlreadyHandedOver());

    const results = await handler.execute(command(["ord_c", "ord_b", "ord_a", "ord_c"]));

    expect(results).toEqual([
      { orderId: "ord_c", outcome: "recorded", adjustmentId: "adj_000001" },
      { orderId: "ord_b", outcome: "refused", message: "Cette commande a déjà été retirée." },
      { orderId: "ord_a", outcome: "recorded", adjustmentId: "adj_000002" },
    ]);
    expect(desk.calls).toEqual(["ord_c", "ord_b", "ord_a"]);
    expect(ledger.recorded.map((one) => [one.orderId, one.intentKey])).toEqual([
      ["ord_c", orderIntentKey(BATCH_KEY, "ord_c")],
      ["ord_a", orderIntentKey(BATCH_KEY, "ord_a")],
    ]);
  });

  it("une intention en cours ailleurs se range en `in_flight`, pas en refus", async () => {
    const { handler, desk } = scene();
    desk.failures.set("ord_a", () => new GestureInFlightError());

    await expect(handler.execute(command(["ord_a", "ord_b"]))).resolves.toEqual([
      { orderId: "ord_a", outcome: "in_flight" },
      { orderId: "ord_b", outcome: "recorded", adjustmentId: "adj_000001" },
    ]);
  });

  it("une erreur technique remonte et interrompt le lot ; les commandes en vol restent écrites", async () => {
    const { handler, desk, ledger } = scene();
    const inFlight = Array.from({ length: HANDOVER_LANES }, (_, index) => `ord_${String(index)}`);
    const waiting = Array.from({ length: HANDOVER_LANES }, (_, index) => `late_${String(index)}`);
    for (const orderId of inFlight.slice(1)) {
      desk.failures.set(orderId, () => new DatabaseDown());
    }

    await expect(handler.execute(command([...inFlight, ...waiting]))).rejects.toBeInstanceOf(
      DatabaseDown,
    );
    expect(desk.calls.slice(0, HANDOVER_LANES)).toEqual(inFlight);
    expect(desk.calls.length).toBeLessThan(inFlight.length + waiting.length);
    expect(ledger.recorded.map((one) => one.orderId)).toContain("ord_0");
  });

  it("un motif « Autre » sans texte ne touche à aucune commande", async () => {
    const { handler, desk } = scene();

    await expect(
      handler.execute(command(["ord_a"], { reasonCode: "other", reasonText: " " })),
    ).rejects.toBeInstanceOf(AdjustmentReasonInvalidError);
    expect(desk.calls).toEqual([]);
  });

  it("un lot vide est refusé sans rien appeler", async () => {
    const { handler, desk } = scene();

    await expect(handler.execute(command([]))).rejects.toBeInstanceOf(HandoverBatchInvalidError);
    expect(desk.calls).toEqual([]);
  });

  it("le même lot rejoué rend les mêmes rattrapages sans rappeler le guichet ni retracer", async () => {
    const { handler, desk, ledger } = scene();

    const first = await handler.execute(command(["ord_a", "ord_b"]));
    const second = await handler.execute(command(["ord_a", "ord_b"]));

    expect(second).toEqual(first);
    expect(desk.calls).toEqual(["ord_a", "ord_b"]);
    expect(ledger.recorded).toHaveLength(2);
  });

  it("une commande refusée se réessaie avec la même clé, une fois la cause levée", async () => {
    const { handler, desk } = scene();
    desk.failures.set("ord_a", () => new AlreadyHandedOver());
    await handler.execute(command(["ord_a"]));

    desk.failures.delete("ord_a");
    await expect(handler.execute(command(["ord_a"]))).resolves.toEqual([
      { orderId: "ord_a", outcome: "recorded", adjustmentId: "adj_000001" },
    ]);
  });

  it("sonne UNE notice pour l'appel, après les validations, vers « À constater »", async () => {
    const { handler, notifier, afterCommit } = scene();
    const ids = ["o1", "o2", "o3", "o4", "o5", "o6", "o7"];

    await handler.execute(command(ids));
    expect(notifier.notices).toEqual([]);
    await afterCommit.commit();

    expect(notifier.notices).toEqual([
      {
        kind: "accounting.adjustment",
        subject: "Rattrapage : 7 retraits enregistrés après coup",
        body: `${STAFF} a enregistré après coup 7 retraits : REF-o1, REF-o2, REF-o3, REF-o4, REF-o5 et 2 autres. Motif : Scan raté.`,
        link: "/commandes/a-constater",
        idempotencyKey: `accounting.adjustment:${STAFF}:${BATCH_KEY}`,
        occurredAt: NOW,
        audience: "b2b_accounting_adjustments:read",
      },
    ]);
  });

  it("un appel rejoué, qui n'écrit rien, ne sonne pas une seconde fois", async () => {
    const { handler, notifier, afterCommit } = scene();

    await handler.execute(command(["ord_a"]));
    await afterCommit.commit();
    await handler.execute(command(["ord_a"]));
    await afterCommit.commit();

    expect(notifier.notices).toHaveLength(1);
  });

  it("ne sonne pas quand aucune commande n'est enregistrée", async () => {
    const { handler, desk, notifier, afterCommit } = scene();
    desk.failures.set("ord_a", () => new AlreadyHandedOver());

    await handler.execute(command(["ord_a"]));
    await afterCommit.commit();

    expect(notifier.notices).toEqual([]);
  });
});

describe("orderIntentKey", () => {
  it("dérive un UUID stable par commande, distinct d'une commande à l'autre", () => {
    const key = orderIntentKey(BATCH_KEY, "ord_a");
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/u);
    expect(orderIntentKey(BATCH_KEY, "ord_a")).toBe(key);
    expect(orderIntentKey(BATCH_KEY, "ord_b")).not.toBe(key);
  });
});
