import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  TransactionalDurablePublisher,
  TransactionalUnitOfWork,
} from "../../../../platform/outbox/__tests__/transactional-durable.js";
import { ShipmentRef } from "../../../../production/channels/handover/index.js";
import { OrderRoundHistoryReader } from "../../../../delivery/channels/handover/index.js";
import {
  HandoverSubjectReader,
  type HandoverSubject,
} from "../../../channels/commerce/handover-subject.reader.js";
import { OrderHandover } from "../../../domain/entities/order-handover.js";
import {
  AfterTheFactDeclarationError,
  HandoverOrderNotFoundError,
  HandoverRefusedError,
  TransferNotReceivedError,
} from "../../../domain/errors/handover-errors.js";
import { OrderHandoverRepository } from "../../../domain/ports/order-handover.repository.js";
import { FixedOrderLock } from "../../__tests__/fixed-order-lock.js";
import { FixedQualityHolds } from "../../__tests__/fixed-quality-holds.js";
import { FixedTransferStatus } from "../../__tests__/fixed-transfer-status.js";
import { AttestingHandoverAdjustmentDesk } from "../attesting-handover-adjustment.desk.js";
import { HandoverAttestation } from "../handover-attestation.service.js";

/**
 * Le guichet des rattrapages, sur la vraie `HandoverAttestation` : le retrait
 * enregistré après coup prend le verrou de la commande, la course et le fait
 * de tout retrait — et le fait porte l'heure DÉCLARÉE, que le commerce lit
 * pour poser le jour de réception. Instants comparés entre eux seulement.
 */
const NOW = new Date(1_900_000_000_000);
const HOUR_MS = 3_600_000;
const YESTERDAY = new Date(NOW.getTime() - 20 * HOUR_MS);

function subject(overrides: Partial<HandoverSubject> = {}): HandoverSubject {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-0001",
    placedByUserId: "usr_1",
    customerLabel: "Les Halles",
    placedAt: new Date(NOW.getTime() - 72 * HOUR_MS),
    requestedDeliveryDate: null,
    pickupLabel: "Le labo",
    status: "confirmed",
    settled: true,
    awaitingShortfallDecision: false,
    settleAtShopTill: null,
    fulfillmentMethod: "pickup",
    note: "",
    lines: [{ sku: "CRO", productName: "Croissant", quantity: 12, saleUnit: "piece" }],
    ...overrides,
  };
}

class ById extends HandoverSubjectReader {
  readonly asked: string[] = [];

  constructor(private readonly found: HandoverSubject | null) {
    super();
  }

  byToken(): Promise<HandoverSubject | null> {
    return Promise.reject(new RangeError("le rattrapage ne lit pas par jeton"));
  }

  byReference(): Promise<HandoverSubject | null> {
    return Promise.reject(new RangeError("le rattrapage ne lit pas par numéro"));
  }

  byOrderId(orderId: string): Promise<HandoverSubject | null> {
    this.asked.push(orderId);
    return Promise.resolve(this.found);
  }

  byOrderIds(): Promise<ReadonlyMap<string, HandoverSubject>> {
    return Promise.reject(new RangeError("le rattrapage ne lit pas par lot"));
  }
}

/** Le dépôt du retrait : ce qui existe déjà, et ce qui a été gravé. */
class Handovers extends OrderHandoverRepository {
  readonly written: OrderHandover[] = [];

  constructor(
    private readonly existing: OrderHandover | null = null,
    private readonly wins = true,
  ) {
    super();
  }

  findByShipment(_shipment: ShipmentRef): Promise<OrderHandover | null> {
    return Promise.resolve(this.existing);
  }

  attest(handover: OrderHandover): Promise<boolean> {
    this.written.push(handover);
    return Promise.resolve(this.wins);
  }
}

/** « Déjà sur une tournée ? », tenu par la scène. */
class Rounds extends OrderRoundHistoryReader {
  readonly asked: string[] = [];
  constructor(private readonly onRound: boolean) {
    super();
  }
  everOnRound(orderId: string): Promise<boolean> {
    this.asked.push(orderId);
    return Promise.resolve(this.onRound);
  }
}

function desk(
  found: HandoverSubject | null = subject(),
  handovers = new Handovers(),
  transfers = new FixedTransferStatus(),
  rounds = new Rounds(false),
) {
  const uow = new TransactionalUnitOfWork();
  const lock = new FixedOrderLock();
  const reader = new ById(found);
  const attestation = new HandoverAttestation(
    handovers,
    new FixedClock(NOW),
    uow,
    new TransactionalDurablePublisher(uow),
    new FixedQualityHolds(),
    transfers,
    lock,
  );
  return {
    desk: new AttestingHandoverAdjustmentDesk(reader, attestation, rounds),
    rounds,
    uow,
    lock,
    reader,
    handovers,
  };
}

const DECLARATION = { handedOverAt: YESTERDAY, reason: "Scan raté" } as const;

describe("AttestingHandoverAdjustmentDesk", () => {
  it("grave le retrait à l'heure déclarée, sous le verrou, et publie le fait à cette heure", async () => {
    const scene = desk();

    const recorded = await scene.desk.recordAfterTheFact("ord_1", "staff-1", DECLARATION);

    expect(recorded).toEqual({ reference: "ORD-0001", handedOverAt: YESTERDAY });
    expect(scene.reader.asked).toEqual(["ord_1"]);
    expect(scene.lock.locked).toEqual(["ord_1"]);
    expect(scene.handovers.written).toHaveLength(1);
    expect(scene.handovers.written[0]).toMatchObject({
      handedOverAt: YESTERDAY,
      handedOverBy: "staff-1",
      via: "manual",
      afterTheFact: { recordedAt: NOW, reason: "Scan raté", timeKnown: true },
    });
    const facts = scene.uow.of("handover.handed_over");
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toMatchObject({
      handedOverAt: YESTERDAY.toISOString(),
      handedOverBy: "staff-1",
      via: "manual",
    });
  });

  it("sans heure : le retrait et son fait sont datés de l'enregistrement", async () => {
    const scene = desk();

    const recorded = await scene.desk.recordAfterTheFact("ord_1", "staff-1", {
      handedOverAt: null,
      reason: "Livreur sans réseau",
    });

    expect(recorded.handedOverAt).toBe(NOW);
    expect(scene.handovers.written[0]?.afterTheFact?.timeKnown).toBe(false);
    expect(scene.uow.of("handover.handed_over")[0]?.payload).toMatchObject({
      handedOverAt: NOW.toISOString(),
    });
  });

  it("une commande inconnue est un 404, et rien n'est verrouillé ni gravé", async () => {
    const scene = desk(null);

    await expect(scene.desk.recordAfterTheFact("ord_x", "staff-1", DECLARATION)).rejects.toThrow(
      HandoverOrderNotFoundError,
    );
    expect(scene.lock.locked).toEqual([]);
    expect(scene.handovers.written).toEqual([]);
  });

  it("une commande déjà retirée est refusée, sans fait ni réannonce", async () => {
    const earlier = OrderHandover.rehydrate("ord_1", "ORD-0001", YESTERDAY, "staff-0", "scan");
    const scene = desk(subject(), new Handovers(earlier));

    await expect(scene.desk.recordAfterTheFact("ord_1", "staff-1", DECLARATION)).rejects.toThrow(
      /déjà été retirée/u,
    );
    expect(scene.handovers.written).toEqual([]);
    expect(scene.uow.committed).toEqual([]);
  });

  it("perdre la course contre un autre poste lève, sans publier", async () => {
    const scene = desk(subject(), new Handovers(null, false));

    await expect(scene.desk.recordAfterTheFact("ord_1", "staff-1", DECLARATION)).rejects.toThrow(
      HandoverRefusedError,
    );
    expect(scene.uow.committed).toEqual([]);
  });

  it("un transfert pas reçu refuse, avec le geste de sortie", async () => {
    const scene = desk(
      subject(),
      new Handovers(),
      new FixedTransferStatus(new Map([["ord_1", "departed"]])),
    );

    await expect(scene.desk.recordAfterTheFact("ord_1", "staff-1", DECLARATION)).rejects.toThrow(
      TransferNotReceivedError,
    );
    expect(scene.handovers.written).toEqual([]);
  });

  it("un retrait ne demande rien à la livraison", async () => {
    const scene = desk();

    await scene.desk.recordAfterTheFact("ord_1", "staff-1", DECLARATION);

    expect(scene.rounds.asked).toEqual([]);
  });

  it("une livraison jamais mise sur une tournée s'enregistre", async () => {
    const scene = desk(subject({ fulfillmentMethod: "delivery" }));

    const recorded = await scene.desk.recordAfterTheFact("ord_1", "staff-1", DECLARATION);

    expect(recorded.handedOverAt).toEqual(YESTERDAY);
    expect(scene.rounds.asked).toEqual(["ord_1"]);
  });

  it("une livraison qui a été sur une tournée est refusée : par l'arrêt de sa tournée", async () => {
    const scene = desk(
      subject({ fulfillmentMethod: "delivery" }),
      new Handovers(),
      new FixedTransferStatus(),
      new Rounds(true),
    );

    await expect(scene.desk.recordAfterTheFact("ord_1", "staff-1", DECLARATION)).rejects.toThrow(
      /arrêt de sa tournée/u,
    );
    expect(scene.handovers.written).toEqual([]);
  });

  it("une heure dans le futur est un 400, et rien n'est gravé", async () => {
    const scene = desk();

    await expect(
      scene.desk.recordAfterTheFact("ord_1", "staff-1", {
        handedOverAt: new Date(NOW.getTime() + HOUR_MS),
        reason: "Scan raté",
      }),
    ).rejects.toThrow(AfterTheFactDeclarationError);
    expect(scene.handovers.written).toEqual([]);
    expect(scene.uow.committed).toEqual([]);
  });
});
