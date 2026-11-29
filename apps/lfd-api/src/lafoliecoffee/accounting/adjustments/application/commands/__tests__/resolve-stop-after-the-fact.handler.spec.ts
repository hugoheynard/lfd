import {
  StopAdjustmentDesk,
  type ResolvedStopAdjustment,
  type StopAdjustmentResolution,
} from "../../../../../../delivery/channels/commerce/index.js";
import { HeldAfterCommit } from "../../../../../../platform/database/__tests__/held-after-commit.js";
import { UnitOfWork } from "../../../../../../platform/database/unit-of-work.js";
import { BackgroundWork } from "../../../../../../platform/events/background-work.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { IntentKeyReusedError } from "../../../../../../platform/intent/intent-errors.js";
import { BusinessError } from "../../../../../../platform/shared/errors/app-error.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  StaffAuthorDirectory,
  StaffAuthors,
} from "../../../../../../staff/directory/domain/staff-author-directory.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../../staff/notifications/domain/ports/staff-notifier.js";
import type { AccountingAdjustment } from "../../../domain/entities/accounting-adjustment.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import { AccountingAdjustmentLedger } from "../../../domain/ports/accounting-adjustment.ledger.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { MemoryPointages, StepRowsLock } from "../../__tests__/pointage-doubles.js";
import { AdjustmentBell } from "../../services/adjustment-bell.js";
import { PointageFall } from "../../services/pointage-fall.js";
import {
  ResolveStopAfterTheFactCommand,
  type StopAfterTheFactOutcome,
} from "../resolve-stop-after-the-fact.command.js";
import { ResolveStopAfterTheFactHandler } from "../resolve-stop-after-the-fact.handler.js";

/**
 * « Constater l'arrêt » : l'orchestration de la comptabilité autour du
 * guichet de la livraison — l'ordre, la trace dans la même unité de travail
 * avec le geste qui dit l'issue, la cloche après la validation seulement,
 * une fois par intention. Instants comparés entre eux seulement, jamais au
 * mur.
 */
const NOW = new Date(1_900_000_000_000);
const DEPARTED = new Date(NOW.getTime() - 30 * 3_600_000);
const DECLARED = new Date(NOW.getTime() - 28 * 3_600_000);
const STAFF = "fiche-compta";

class TrackingUnitOfWork extends UnitOfWork {
  open = false;
  runs = 0;

  async run<T>(work: () => Promise<T>): Promise<T> {
    this.runs += 1;
    this.open = true;
    try {
      return await work();
    } finally {
      this.open = false;
    }
  }
}

class RefusedByDelivery extends BusinessError {
  constructor() {
    super("delivery.stop_already_resolved", "Cet arrêt est déjà clos.");
  }
}

class RecordingDesk extends StopAdjustmentDesk {
  readonly calls: {
    readonly stopId: string;
    readonly staffUserId: string;
    readonly resolution: StopAdjustmentResolution;
    readonly inUnit: boolean;
  }[] = [];
  refuse = false;

  constructor(
    private readonly log: string[],
    private readonly uow: TrackingUnitOfWork,
  ) {
    super();
  }

  resolveAfterTheFact(
    stopId: string,
    staffUserId: string,
    resolution: StopAdjustmentResolution,
  ): Promise<ResolvedStopAdjustment> {
    this.log.push("desk");
    this.calls.push({ stopId, staffUserId, resolution, inUnit: this.uow.open });
    if (this.refuse) {
      return Promise.reject(new RefusedByDelivery());
    }
    const handedOverAt =
      resolution.outcome === "handed_over" ? (resolution.handedOverAt ?? DEPARTED) : null;
    return Promise.resolve({
      orderId: "ord_1",
      reference: "ORD-0042",
      outcome: resolution.outcome,
      handedOverAt,
      timeKnown: resolution.outcome !== "handed_over" || resolution.handedOverAt !== null,
    });
  }
}

class RecordingLedger extends AccountingAdjustmentLedger {
  readonly recorded: { readonly adjustment: AccountingAdjustment; readonly inUnit: boolean }[] = [];

  constructor(
    private readonly log: string[],
    private readonly uow: TrackingUnitOfWork,
  ) {
    super();
  }

  record(adjustment: AccountingAdjustment): Promise<void> {
    this.log.push("trace");
    this.recorded.push({ adjustment, inUnit: this.uow.open });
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

class OneAuthor extends StaffAuthorDirectory {
  identify(): Promise<StaffAuthors> {
    return Promise.resolve(
      new StaffAuthors(
        new Map([
          [
            STAFF,
            {
              staffUserId: STAFF,
              firstName: "Inès",
              lastName: "Compta",
              role: "comptabilite",
              roleLabel: "Comptabilité",
              jobTitle: "",
            },
          ],
        ]),
      ),
    );
  }
}

function scene() {
  const log: string[] = [];
  const uow = new TrackingUnitOfWork();
  const desk = new RecordingDesk(log, uow);
  const ledger = new RecordingLedger(log, uow);
  const notifier = new RecordingNotifier();
  const afterCommit = new HeldAfterCommit();
  // Le journal d'étapes du pointage est à part : les ordres déjà vérifiés ici ne bougent pas.
  const pointages = new MemoryPointages();
  const handler = new ResolveStopAfterTheFactHandler(
    desk,
    ledger,
    new AdjustmentBell(notifier, new OneAuthor(), afterCommit, new BackgroundWork()),
    new PointageFall(pointages, new StepRowsLock({ log: [] }), new RecordingPublisher()),
    inMemoryIntents(),
    new FixedIdGenerator("adj"),
    new FixedClock(NOW),
    uow,
  );
  return { log, uow, desk, ledger, notifier, afterCommit, pointages, handler };
}

function command(
  resolution: StopAfterTheFactOutcome = { outcome: "handed_over", handedOverAt: null },
  overrides: Partial<{
    intentKey: string;
    reasonCode: ResolveStopAfterTheFactCommand["reasonCode"];
    reasonText: string;
  }> = {},
): ResolveStopAfterTheFactCommand {
  return new ResolveStopAfterTheFactCommand(
    "stop_1",
    STAFF,
    overrides.intentKey ?? "intent-1",
    resolution,
    overrides.reasonCode ?? "scan_missed",
    overrides.reasonText ?? "téléphone déchargé",
  );
}

describe("ResolveStopAfterTheFactHandler", () => {
  it("appelle le guichet, puis écrit la trace de l'issue, dans la même unité de travail", async () => {
    const { handler, log, desk, ledger, uow } = scene();

    const id = await handler.execute(command());

    expect(id).toBe("adj_000001");
    expect(log).toEqual(["desk", "trace"]);
    expect(uow.runs).toBe(1);
    expect(desk.calls).toEqual([
      {
        stopId: "stop_1",
        staffUserId: STAFF,
        resolution: {
          outcome: "handed_over",
          handedOverAt: null,
          reason: "Scan raté — téléphone déchargé",
        },
        inUnit: true,
      },
    ]);
    const [trace] = ledger.recorded;
    expect(trace?.inUnit).toBe(true);
    expect(trace?.adjustment).toMatchObject({
      id: "adj_000001",
      orderId: "ord_1",
      gesture: "stop_handed_over",
      staffUserId: STAFF,
      recordedAt: NOW,
      intentKey: "intent-1",
    });
    expect(trace?.adjustment.reason.describe()).toBe("Scan raté — téléphone déchargé");
  });

  it("chaque issue a son geste dans la trace ; le motif ne voyage au guichet que pour une remise", async () => {
    const cases = [
      [{ outcome: "already_handed_over" }, "stop_already_handed_over"],
      [{ outcome: "brought_back" }, "stop_brought_back"],
      [{ outcome: "order_cancelled" }, "stop_order_cancelled"],
    ] as const;
    for (const [resolution, gesture] of cases) {
      const { handler, desk, ledger } = scene();

      await handler.execute(command(resolution));

      expect(desk.calls[0]?.resolution).toEqual(resolution);
      expect(ledger.recorded[0]?.adjustment.gesture).toBe(gesture);
    }
  });

  it("🔴 ne sonne qu'APRÈS la validation, et la cloche dit l'issue", async () => {
    const { handler, notifier, afterCommit } = scene();

    await handler.execute(command({ outcome: "handed_over", handedOverAt: DECLARED }));
    expect(notifier.notices).toEqual([]);

    await afterCommit.commit();
    expect(notifier.notices).toEqual([
      {
        kind: "accounting.adjustment",
        subject: "Rattrapage : remise à la porte constatée pour ORD-0042",
        body: notifier.notices[0]?.body,
        link: "/commandes/ord_1",
        idempotencyKey: `accounting.adjustment:${STAFF}:intent-1`,
        occurredAt: NOW,
        audience: "b2b_accounting_adjustments:read",
      },
    ]);
    expect(notifier.notices[0]?.body).toMatch(
      /^Inès Compta a constaté la remise à la porte de ORD-0042 \(remise le .+\)\. Motif : Scan raté — téléphone déchargé\.$/u,
    );
  });

  it("sans heure, la cloche dit « heure non connue, datée du départ de la tournée »", async () => {
    const { handler, notifier, afterCommit } = scene();

    await handler.execute(command());
    await afterCommit.commit();

    expect(notifier.notices[0]?.body).toMatch(
      /heure non connue, datée du départ de la tournée le /u,
    );
  });

  it("rapportée, déjà remise, annulée : la cloche le dit, sans heure", async () => {
    const back = scene();
    await back.handler.execute(command({ outcome: "brought_back" }));
    await back.afterCommit.commit();
    expect(back.notifier.notices[0]?.subject).toBe(
      "Rattrapage : marchandise rapportée au dépôt pour ORD-0042",
    );
    expect(back.notifier.notices[0]?.body).toBe(
      "Inès Compta a constaté que ORD-0042 est revenue au dépôt. Motif : Scan raté — téléphone déchargé.",
    );

    const counter = scene();
    await counter.handler.execute(command({ outcome: "already_handed_over" }));
    await counter.afterCommit.commit();
    expect(counter.notifier.notices[0]?.subject).toBe(
      "Rattrapage : arrêt clos, commande déjà retirée pour ORD-0042",
    );

    const cancelled = scene();
    await cancelled.handler.execute(command({ outcome: "order_cancelled" }));
    await cancelled.afterCommit.commit();
    expect(cancelled.notifier.notices[0]?.subject).toBe(
      "Rattrapage : arrêt clos, commande annulée pour ORD-0042",
    );
    expect(cancelled.notifier.notices[0]?.body).toBe(
      "Inès Compta a clos l'arrêt de tournée de ORD-0042, annulée. Motif : Scan raté — téléphone déchargé.",
    );
  });

  it("un refus de la livraison n'écrit aucune trace, ne sonne pas, et rend l'intention", async () => {
    const { handler, desk, ledger, notifier, afterCommit } = scene();
    desk.refuse = true;

    await expect(handler.execute(command())).rejects.toThrow(/déjà clos/u);
    afterCommit.discard();
    await afterCommit.commit();

    expect(ledger.recorded).toEqual([]);
    expect(notifier.notices).toEqual([]);

    desk.refuse = false;
    await expect(handler.execute(command())).resolves.toBe("adj_000001");
  });

  it("un motif « Autre » sans texte est refusé avant tout appel à la livraison", async () => {
    const { handler, desk, ledger } = scene();

    await expect(
      handler.execute(command(undefined, { reasonCode: "other", reasonText: " " })),
    ).rejects.toBeInstanceOf(AdjustmentReasonInvalidError);
    expect(desk.calls).toEqual([]);
    expect(ledger.recorded).toEqual([]);
  });

  it("un double clic rend le même rattrapage, sans rappeler le guichet ni retracer ni resonner", async () => {
    const { handler, desk, ledger, notifier, afterCommit } = scene();

    const first = await handler.execute(command());
    const second = await handler.execute(command());
    await afterCommit.commit();

    expect(second).toBe(first);
    expect(desk.calls).toHaveLength(1);
    expect(ledger.recorded).toHaveLength(1);
    expect(notifier.notices).toHaveLength(1);
  });

  it("la même clé avec une autre issue, ou une autre heure, est refusée", async () => {
    const { handler, desk } = scene();

    await handler.execute(command());

    await expect(handler.execute(command({ outcome: "brought_back" }))).rejects.toBeInstanceOf(
      IntentKeyReusedError,
    );
    await expect(
      handler.execute(command({ outcome: "handed_over", handedOverAt: DECLARED })),
    ).rejects.toBeInstanceOf(IntentKeyReusedError);
    expect(desk.calls).toHaveLength(1);
  });
});
