import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  TransactionalDurablePublisher,
  TransactionalUnitOfWork,
} from "../../../../platform/outbox/__tests__/transactional-durable.js";
import { ShipmentRef } from "../../../../production/channels/handover/index.js";
import {
  HandoverSubjectReader,
  type HandoverSubject,
} from "../../../channels/commerce/handover-subject.reader.js";
import { OrderHandover } from "../../../domain/entities/order-handover.js";
import {
  AfterTheFactDeclarationError,
  HandoverOrderNotFoundError,
  HandoverRefusedError,
} from "../../../domain/errors/handover-errors.js";
import { OrderHandoverRepository } from "../../../domain/ports/order-handover.repository.js";
import { FixedOrderLock } from "../../__tests__/fixed-order-lock.js";
import { FixedQualityHolds } from "../../__tests__/fixed-quality-holds.js";
import { FixedTransferStatus } from "../../__tests__/fixed-transfer-status.js";
import { HandoverAttestation } from "../handover-attestation.service.js";
import { HandoverDeclaredAttestor } from "../handover-declared-attestor.js";

/**
 * « Atteste cette remise, constatée après coup » sur la vraie
 * `HandoverAttestation` : une LIVRAISON est admise (règle de la porte), le
 * verrou de la commande, la course et le fait de tout retrait — et sans
 * heure, la remise et son fait sont datés du DÉPART de la tournée, pas de
 * l'enregistrement (`le-pointage-et-les-rattrapages.md`). Instants
 * comparés entre eux seulement.
 */
const NOW = new Date(1_900_000_000_000);
const HOUR_MS = 3_600_000;
const DEPARTED = new Date(NOW.getTime() - 30 * HOUR_MS);
const DECLARED = new Date(NOW.getTime() - 28 * HOUR_MS);

function delivery(overrides: Partial<HandoverSubject> = {}): HandoverSubject {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-0001",
    placedByUserId: "usr_1",
    customerLabel: "Chalet des Tournées",
    placedAt: new Date(NOW.getTime() - 96 * HOUR_MS),
    requestedDeliveryDate: null,
    pickupLabel: null,
    status: "confirmed",
    settled: true,
    awaitingShortfallDecision: false,
    settleAtShopTill: null,
    settledOutside: null,
    fulfillmentMethod: "delivery",
    note: "",
    lines: [{ sku: "CRO", productName: "Croissant", quantity: 12, saleUnit: "piece" }],
    ...overrides,
  };
}

class ById extends HandoverSubjectReader {
  constructor(private readonly found: HandoverSubject | null) {
    super();
  }

  byToken(): Promise<HandoverSubject | null> {
    return Promise.reject(new RangeError("le rattrapage ne lit pas par jeton"));
  }

  byReference(): Promise<HandoverSubject | null> {
    return Promise.reject(new RangeError("le rattrapage ne lit pas par numéro"));
  }

  byOrderId(): Promise<HandoverSubject | null> {
    return Promise.resolve(this.found);
  }

  byOrderIds(): Promise<ReadonlyMap<string, HandoverSubject>> {
    return Promise.reject(new RangeError("le rattrapage ne lit pas par lot"));
  }
}

class Handovers extends OrderHandoverRepository {
  readonly written: OrderHandover[] = [];

  constructor(private readonly existing: OrderHandover | null = null) {
    super();
  }

  findByShipment(_shipment: ShipmentRef): Promise<OrderHandover | null> {
    return Promise.resolve(this.existing);
  }

  attest(handover: OrderHandover): Promise<boolean> {
    this.written.push(handover);
    return Promise.resolve(true);
  }
}

function attestor(found: HandoverSubject | null = delivery(), handovers = new Handovers()) {
  const uow = new TransactionalUnitOfWork();
  const lock = new FixedOrderLock();
  const attestation = new HandoverAttestation(
    handovers,
    new FixedClock(NOW),
    uow,
    new TransactionalDurablePublisher(uow),
    new FixedQualityHolds(),
    new FixedTransferStatus(),
    lock,
  );
  return {
    attestor: new HandoverDeclaredAttestor(new ById(found), attestation),
    uow,
    lock,
    handovers,
  };
}

const REQUEST = {
  orderId: "ord_1",
  by: "staff-compta",
  handedOverAt: null,
  reason: "Scan raté",
  departedAt: DEPARTED,
} as const;

describe("HandoverDeclaredAttestor", () => {
  it("🔴 une livraison, sans heure : la remise et son fait sont datés du départ de la tournée", async () => {
    const scene = attestor();

    const declared = await scene.attestor.attestDeclared(REQUEST);

    expect(declared).toEqual({ reference: "ORD-0001", handedOverAt: DEPARTED, timeKnown: false });
    expect(scene.lock.locked).toEqual(["ord_1"]);
    expect(scene.handovers.written[0]).toMatchObject({
      handedOverAt: DEPARTED,
      handedOverBy: "staff-compta",
      via: "manual",
      afterTheFact: { recordedAt: NOW, reason: "Scan raté", timeKnown: false },
    });
    expect(scene.uow.of("handover.handed_over")[0]?.payload).toMatchObject({
      handedOverAt: DEPARTED.toISOString(),
      via: "manual",
    });
  });

  it("à une heure donnée : elle est gravée, heure connue", async () => {
    const scene = attestor();

    const declared = await scene.attestor.attestDeclared({ ...REQUEST, handedOverAt: DECLARED });

    expect(declared).toEqual({ reference: "ORD-0001", handedOverAt: DECLARED, timeKnown: true });
  });

  it("la règle de la porte : un manque qui attend sa décision ne refuse pas", async () => {
    const scene = attestor(delivery({ awaitingShortfallDecision: true }));

    await expect(scene.attestor.attestDeclared(REQUEST)).resolves.toMatchObject({
      handedOverAt: DEPARTED,
    });
  });

  it("une commande inconnue est un 404, rien n'est verrouillé", async () => {
    const scene = attestor(null);

    await expect(scene.attestor.attestDeclared(REQUEST)).rejects.toThrow(
      HandoverOrderNotFoundError,
    );
    expect(scene.lock.locked).toEqual([]);
  });

  it("une commande déjà retirée refuse, sans rien graver ni publier", async () => {
    const earlier = OrderHandover.rehydrate("ord_1", "ORD-0001", DECLARED, "staff-0", "scan");
    const scene = attestor(delivery(), new Handovers(earlier));

    await expect(scene.attestor.attestDeclared(REQUEST)).rejects.toThrow(HandoverRefusedError);
    expect(scene.handovers.written).toEqual([]);
    expect(scene.uow.committed).toEqual([]);
  });

  it("une heure antérieure au départ est un 400", async () => {
    const scene = attestor();

    await expect(
      scene.attestor.attestDeclared({
        ...REQUEST,
        handedOverAt: new Date(DEPARTED.getTime() - HOUR_MS),
      }),
    ).rejects.toThrow(AfterTheFactDeclarationError);
    expect(scene.handovers.written).toEqual([]);
  });
});
