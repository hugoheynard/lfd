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
import {
  ObservedOrderRoundDesk,
  type ObservedOrder,
  type ObservedOrderRoundOutcome,
} from "../../../../../../delivery/channels/commerce/index.js";
import {
  HandoverAdjustmentDesk,
  type HandoverAdjustmentDeclaration,
  type RecordedHandoverAdjustment,
} from "../../../../../../handover/channels/commerce/index.js";
import type { AccountingAdjustment } from "../../../domain/entities/accounting-adjustment.js";
import { AdjustmentReasonInvalidError } from "../../../domain/errors/adjustment-errors.js";
import { AccountingAdjustmentLedger } from "../../../domain/ports/accounting-adjustment.ledger.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { MemoryPointages, StepRowsLock } from "../../__tests__/pointage-doubles.js";
import { AdjustmentBell } from "../../services/adjustment-bell.js";
import { HandoverAfterTheFactRecorder } from "../../services/handover-after-the-fact-recorder.js";
import { PointageFall } from "../../services/pointage-fall.js";
import { RecordHandoverAfterTheFactCommand } from "../record-handover-after-the-fact.command.js";
import { RecordHandoverAfterTheFactHandler } from "../record-handover-after-the-fact.handler.js";

/**
 * « Enregistrer le retrait » : l'orchestration de la comptabilité autour du
 * guichet du retrait — l'ordre, la trace dans la même unité de travail, la
 * cloche après la validation seulement, une fois par intention. Instants
 * comparés entre eux seulement, jamais au mur.
 */
const NOW = new Date(1_900_000_000_000);
const DECLARED = new Date(NOW.getTime() - 20 * 3_600_000);
const STAFF = "fiche-compta";

/** Une unité de travail qui dit si elle est ouverte : la trace doit s'y écrire. */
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

class RefusedByHandover extends BusinessError {
  constructor() {
    super("handover.refused", "Cette commande a déjà été retirée.");
  }
}

class RecordingDesk extends HandoverAdjustmentDesk {
  readonly calls: {
    readonly orderId: string;
    readonly staffUserId: string;
    readonly declaration: HandoverAdjustmentDeclaration;
    readonly inUnit: boolean;
  }[] = [];
  refuse = false;

  constructor(
    private readonly log: string[],
    private readonly uow: TrackingUnitOfWork,
  ) {
    super();
  }

  recordAfterTheFact(
    orderId: string,
    staffUserId: string,
    declaration: HandoverAdjustmentDeclaration,
  ): Promise<RecordedHandoverAdjustment> {
    this.log.push("desk");
    this.calls.push({ orderId, staffUserId, declaration, inUnit: this.uow.open });
    if (this.refuse) {
      return Promise.reject(new RefusedByHandover());
    }
    return Promise.resolve({
      reference: "ORD-0042",
      handedOverAt: declaration.handedOverAt ?? NOW,
    });
  }
}

/** Le guichet de la livraison : il note le constat reçu, et s'il l'a été dans l'unité. */
class RecordingRoundDesk extends ObservedOrderRoundDesk {
  readonly calls: { readonly observed: ObservedOrder; readonly inUnit: boolean }[] = [];

  constructor(
    private readonly log: string[],
    private readonly uow: TrackingUnitOfWork,
  ) {
    super();
  }

  observe(observed: ObservedOrder): Promise<ObservedOrderRoundOutcome> {
    this.log.push("rounds");
    this.calls.push({ observed, inUnit: this.uow.open });
    return Promise.resolve({ kind: "none" });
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
  const rounds = new RecordingRoundDesk(log, uow);
  const ledger = new RecordingLedger(log, uow);
  const notifier = new RecordingNotifier();
  const afterCommit = new HeldAfterCommit();
  // Le journal d'étapes du pointage est à part : les ordres déjà vérifiés ici ne bougent pas.
  const pointages = new MemoryPointages();
  const handler = new RecordHandoverAfterTheFactHandler(
    new HandoverAfterTheFactRecorder(
      desk,
      rounds,
      ledger,
      new AdjustmentBell(notifier, new OneAuthor(), afterCommit, new BackgroundWork()),
      new PointageFall(pointages, new StepRowsLock({ log: [] }), new RecordingPublisher()),
      new FixedIdGenerator("adj"),
      new FixedClock(NOW),
      uow,
    ),
    inMemoryIntents(),
  );
  return { log, uow, desk, rounds, ledger, notifier, afterCommit, pointages, handler };
}

function command(
  overrides: Partial<{
    intentKey: string;
    reasonCode: RecordHandoverAfterTheFactCommand["reasonCode"];
    reasonText: string;
    handedOverAt: Date | null;
  }> = {},
): RecordHandoverAfterTheFactCommand {
  return new RecordHandoverAfterTheFactCommand(
    "ord_1",
    STAFF,
    overrides.intentKey ?? "intent-1",
    overrides.reasonCode ?? "scan_missed",
    overrides.reasonText ?? "lecteur en panne",
    overrides.handedOverAt === undefined ? DECLARED : overrides.handedOverAt,
  );
}

describe("RecordHandoverAfterTheFactHandler", () => {
  it("appelle le guichet, puis écrit la trace, dans la même unité de travail, et rend son id", async () => {
    const { handler, log, desk, ledger, uow } = scene();

    const id = await handler.execute(command());

    expect(id).toBe("adj_000001");
    expect(log).toEqual(["desk", "rounds", "trace"]);
    expect(uow.runs).toBe(1);
    expect(desk.calls).toEqual([
      {
        orderId: "ord_1",
        staffUserId: STAFF,
        declaration: { handedOverAt: DECLARED, reason: "Scan raté — lecteur en panne" },
        inUnit: true,
      },
    ]);
    expect(ledger.recorded).toHaveLength(1);
    const [trace] = ledger.recorded;
    expect(trace?.inUnit).toBe(true);
    expect(trace?.adjustment).toMatchObject({
      id: "adj_000001",
      orderId: "ord_1",
      gesture: "handover_recorded",
      staffUserId: STAFF,
      recordedAt: NOW,
      intentKey: "intent-1",
    });
    expect(trace?.adjustment.reason.code).toBe("scan_missed");
    expect(trace?.adjustment.reason.describe()).toBe("Scan raté — lecteur en panne");
  });

  it("ne sonne la cloche qu'APRÈS la validation, adressée à qui tient la lecture des rattrapages", async () => {
    const { handler, notifier, afterCommit } = scene();

    await handler.execute(command());
    expect(notifier.notices).toEqual([]);

    await afterCommit.commit();
    expect(notifier.notices).toHaveLength(1);
    expect(notifier.notices[0]?.body).toMatch(
      /^Inès Compta a enregistré le retrait de ORD-0042 \(retiré le .+\)\. Motif : Scan raté — lecteur en panne\.$/u,
    );
    expect(notifier.notices).toEqual([
      {
        kind: "accounting.adjustment",
        subject: "Rattrapage : retrait de ORD-0042 enregistré après coup",
        body: notifier.notices[0]?.body,
        link: "/commandes/ord_1",
        idempotencyKey: `accounting.adjustment:${STAFF}:intent-1`,
        occurredAt: NOW,
        audience: "b2b_accounting_adjustments:read",
      },
    ]);
  });

  it("sans heure, la cloche dit « heure non connue » et le guichet reçoit `null`", async () => {
    const { handler, desk, notifier, afterCommit } = scene();

    await handler.execute(command({ handedOverAt: null }));
    await afterCommit.commit();

    expect(desk.calls[0]?.declaration.handedOverAt).toBeNull();
    expect(notifier.notices[0]?.body).toMatch(/heure non connue, enregistré le /u);
  });

  it("un refus du retrait n'écrit aucune trace, ne sonne pas, et rend l'intention", async () => {
    const { handler, desk, ledger, notifier, afterCommit } = scene();
    desk.refuse = true;

    await expect(handler.execute(command())).rejects.toThrow(/déjà été retirée/u);
    afterCommit.discard();
    await afterCommit.commit();

    expect(ledger.recorded).toEqual([]);
    expect(notifier.notices).toEqual([]);

    // L'intention rendue : le même écran peut réessayer avec la même clé.
    desk.refuse = false;
    await expect(handler.execute(command())).resolves.toBe("adj_000001");
  });

  it("prévient la livraison (`received`) au nom de l'auteur, dans l'unité, après le retrait", async () => {
    const { handler, rounds } = scene();

    await handler.execute(command());

    expect(rounds.calls).toEqual([
      { observed: { orderId: "ord_1", observation: "received", staffUserId: STAFF }, inUnit: true },
    ]);
  });

  it("un refus du retrait ne prévient pas la livraison", async () => {
    const { handler, desk, rounds } = scene();
    desk.refuse = true;

    await expect(handler.execute(command())).rejects.toThrow(/déjà été retirée/u);

    expect(rounds.calls).toEqual([]);
  });

  it("un motif « Autre » sans texte est refusé avant tout appel au retrait", async () => {
    const { handler, desk, ledger } = scene();

    await expect(
      handler.execute(command({ reasonCode: "other", reasonText: " " })),
    ).rejects.toBeInstanceOf(AdjustmentReasonInvalidError);
    expect(desk.calls).toEqual([]);
    expect(ledger.recorded).toEqual([]);
  });

  it("un double clic rend le même rattrapage, sans rappeler le guichet ni retracer", async () => {
    const { handler, desk, ledger, notifier, afterCommit } = scene();

    const first = await handler.execute(command());
    const second = await handler.execute(command());
    await afterCommit.commit();

    expect(second).toBe(first);
    expect(desk.calls).toHaveLength(1);
    expect(ledger.recorded).toHaveLength(1);
    expect(notifier.notices).toHaveLength(1);
  });

  it("la même clé avec une autre heure est refusée : ce n'est plus la même intention", async () => {
    const { handler, desk } = scene();

    await handler.execute(command());

    await expect(handler.execute(command({ handedOverAt: null }))).rejects.toBeInstanceOf(
      IntentKeyReusedError,
    );
    expect(desk.calls).toHaveLength(1);
  });
});

/**
 * La chute du pointage est une écriture (`le-pointage-et-les-rattrapages.md`) : un rattrapage retire le pointage vivant du bon dans SA propre unité.
 */
describe("RecordHandoverAfterTheFactHandler — le pointage tombe", () => {
  it("un bon pointé, rattrapé : son pointage tombe sans auteur, cause « rattrapé »", async () => {
    const { handler, pointages } = scene();
    const live = pointages.seed("ord_1", new Date(NOW.getTime() - 3_600_000));

    await handler.execute(command());

    expect(pointages.liveOrderIds()).toEqual([]);
    expect(live.retraction).toEqual({ at: NOW, byStaffId: null, cause: "adjusted" });
  });

  it("un bon jamais pointé : rien ne tombe", async () => {
    const { handler, pointages } = scene();

    await handler.execute(command());

    expect(pointages.rows).toEqual([]);
  });
});
