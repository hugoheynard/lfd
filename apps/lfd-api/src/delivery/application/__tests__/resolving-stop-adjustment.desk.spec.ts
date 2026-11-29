import { DirectUnitOfWork } from "../../../platform/database/__tests__/direct-unit-of-work.js";
import { BusinessError } from "../../../platform/shared/errors/app-error.js";
import { FixedClock } from "../../../platform/time/fixed-clock.js";
import type { DeliveryOrderState } from "../../channels/commerce/index.js";
import {
  DELIVERY_ORDERS_BROUGHT_BACK,
  DeclaredHandoverAttestor,
  type DeclaredHandover,
  type DeclaredHandoverRequest,
} from "../../channels/handover/index.js";
import { DeliveryRound } from "../../domain/entities/delivery-round.js";
import type { StopDecisionSnapshot } from "../../domain/entities/stop-decision.js";
import {
  StaffAuthorDirectory,
  StaffAuthors,
} from "../../../staff/directory/domain/staff-author-directory.js";
import {
  StopOrderCancelledError,
  StopRoundNeverDepartedError,
  StopToResolveNotFoundError,
} from "../../domain/errors/delivery-stop-adjustment-errors.js";
import { StopRoundLocator } from "../../domain/ports/stop-round.locator.js";
import {
  InMemoryStopDecisions,
  openDecision,
  RecordingDurable,
} from "../commands/__tests__/decision-doubles.js";
import { FixedOrderStates } from "../commands/__tests__/doorstep-doubles.js";
import {
  deliveryOn,
  FixedDeliveryOrders,
  InMemoryDeliveryRounds,
} from "../commands/__tests__/round-doubles.js";
import { AfterTheFactBringBack } from "../after-the-fact-bring-back.js";
import { ResolvingStopAdjustmentDesk } from "../resolving-stop-adjustment.desk.js";

/**
 * « Constater l'arrêt », côté livraison (`plan-pointage-avant-facture.md`,
 * § 13.2, § 18) : la tournée verrouillée AVANT que le retrait ne verrouille
 * la commande, l'arrêt clos par l'agrégat, et selon l'issue l'attestation
 * après coup ou le fait durable du retour. Instants comparés entre eux
 * seulement, jamais au mur.
 */
const DEPARTED = new Date(1_000);
const RETURNED = new Date(9_000);
const NOW = new Date(50_000);
const STAFF = "fiche-compta";
const DAY = "2030-03-12";

/** Une tournée partie, rentrée par le staff, deux arrêts restés ouverts. */
function returnedRound(departedAt: Date | null = DEPARTED): DeliveryRound {
  const round = DeliveryRound.restore({
    id: "r_1",
    serviceDay: DAY,
    vehicleId: "v_1",
    vehicleName: "Kangoo",
    passage: 1,
    version: 3,
    departedAt,
    driverStaffId: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    stops: [
      { kind: "order", id: "s_1", orderId: "o_1", position: 1, closedAt: null },
      { kind: "order", id: "s_2", orderId: "o_2", position: 2, closedAt: null },
    ],
  });
  if (departedAt !== null) {
    round.returnToDepot(RETURNED, { staffUserId: "staff_admin", name: "Admin" });
  }
  return DeliveryRound.restore(round.toSnapshot());
}

/** Les tournées en mémoire, qui notent le verrou pris. */
class LockingRounds extends InMemoryDeliveryRounds {
  constructor(
    private readonly log: string[],
    round: DeliveryRound,
  ) {
    super(round);
  }

  override loadForDecision(id: string): Promise<DeliveryRound | null> {
    this.log.push(`lock-round:${id}`);
    return super.loadForDecision(id);
  }
}

class KnownStops extends StopRoundLocator {
  roundOf(stopId: string): Promise<string | null> {
    return Promise.resolve(stopId.startsWith("s_") ? "r_1" : null);
  }
}

class RecordingStates extends FixedOrderStates {
  constructor(
    private readonly log: string[],
    states: readonly DeliveryOrderState[],
  ) {
    super(states);
  }

  override statesOf(orderIds: readonly string[]): Promise<readonly DeliveryOrderState[]> {
    this.log.push("states");
    return super.statesOf(orderIds);
  }
}

/** L'annuaire : la fiche de la comptabilité, nommée. */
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

class RefusedByHandover extends BusinessError {
  constructor() {
    super("handover.refused", "Cette commande n'est pas réglée.");
  }
}

/** Le retrait, doublé : il note l'appel, et l'heure retenue est celle du départ sans heure. */
class RecordingAttestor extends DeclaredHandoverAttestor {
  readonly requests: DeclaredHandoverRequest[] = [];
  refuse = false;

  constructor(private readonly log: string[]) {
    super();
  }

  attestDeclared(request: DeclaredHandoverRequest): Promise<DeclaredHandover> {
    this.log.push("lock-order+attest");
    this.requests.push(request);
    if (this.refuse) {
      return Promise.reject(new RefusedByHandover());
    }
    return Promise.resolve({
      reference: "ORD-o_1",
      handedOverAt: request.handedOverAt ?? request.departedAt,
      timeKnown: request.handedOverAt !== null,
    });
  }
}

function scene(
  options: {
    readonly state?: DeliveryOrderState["state"];
    readonly departed?: boolean;
    readonly decisions?: readonly StopDecisionSnapshot[];
  } = {},
) {
  const log: string[] = [];
  const rounds = new LockingRounds(
    log,
    returnedRound(options.departed === false ? null : DEPARTED),
  );
  const attestor = new RecordingAttestor(log);
  const durable = new RecordingDurable();
  const decisions = new InMemoryStopDecisions(...(options.decisions ?? []));
  const desk = new ResolvingStopAdjustmentDesk(
    new KnownStops(),
    rounds,
    new RecordingStates(log, [{ orderId: "o_1", state: options.state ?? "open", ready: true }]),
    new FixedDeliveryOrders([deliveryOn("o_1", DAY), deliveryOn("o_2", DAY)]),
    attestor,
    new AfterTheFactBringBack(decisions, new OneAuthor(), durable),
    new FixedClock(NOW),
    new DirectUnitOfWork(),
  );
  return { log, rounds, attestor, durable, decisions, desk };
}

function closedAtOf(rounds: InMemoryDeliveryRounds, stopId: string): Date | null | undefined {
  return rounds
    .stored("r_1")
    ?.toSnapshot()
    .stops.find((stop) => stop.id === stopId)?.closedAt;
}

describe("ResolvingStopAdjustmentDesk", () => {
  it("🔴 remise sans heure : la tournée verrouillée d'abord, puis le retrait atteste au DÉPART, l'arrêt clos", async () => {
    const { desk, log, attestor, rounds, durable } = scene();

    const resolved = await desk.resolveAfterTheFact("s_1", STAFF, {
      outcome: "handed_over",
      handedOverAt: null,
      reason: "Scan raté",
    });

    expect(log).toEqual(["lock-round:r_1", "states", "lock-order+attest"]);
    expect(attestor.requests).toEqual([
      { orderId: "o_1", by: STAFF, handedOverAt: null, reason: "Scan raté", departedAt: DEPARTED },
    ]);
    expect(resolved).toEqual({
      orderId: "o_1",
      reference: "ORD-o_1",
      outcome: "handed_over",
      handedOverAt: DEPARTED,
      timeKnown: false,
    });
    expect(closedAtOf(rounds, "s_1")).toBe(NOW);
    expect(closedAtOf(rounds, "s_2")).toBeNull();
    expect(rounds.stored("r_1")?.returnedAt).toBe(RETURNED);
    expect(durable.facts).toEqual([]);
  });

  it("remise à une heure donnée : elle part telle quelle au retrait", async () => {
    const { desk, attestor } = scene();
    const declared = new Date(2_000);

    const resolved = await desk.resolveAfterTheFact("s_1", STAFF, {
      outcome: "handed_over",
      handedOverAt: declared,
      reason: "Livreur sans réseau",
    });

    expect(attestor.requests[0]?.handedOverAt).toBe(declared);
    expect(resolved).toMatchObject({ handedOverAt: declared, timeKnown: true });
  });

  it("🔴 rapportée : l'arrêt clos et le fait durable du retour écrit — le retrait reprend la garde", async () => {
    const { desk, attestor, rounds, durable } = scene();

    const resolved = await desk.resolveAfterTheFact("s_1", STAFF, { outcome: "brought_back" });

    expect(attestor.requests).toEqual([]);
    expect(closedAtOf(rounds, "s_1")).toBe(NOW);
    expect(durable.payloadsOf(DELIVERY_ORDERS_BROUGHT_BACK)).toEqual([
      {
        roundId: "r_1",
        shipments: [{ orderId: "o_1", rank: 1 }],
        broughtBackAt: NOW.toISOString(),
      },
    ]);
    expect(resolved).toEqual({
      orderId: "o_1",
      reference: "ORD-o_1",
      outcome: "brought_back",
      handedOverAt: null,
      timeKnown: true,
    });
  });

  it("🔴 rapportée sans signalement : la décision « rapporter » naît prise — la composition la proposera à replacer", async () => {
    const { desk, decisions } = scene();

    await desk.resolveAfterTheFact("s_1", STAFF, { outcome: "brought_back" });

    expect(decisions.stored("s_1")).toEqual({
      stopId: "s_1",
      roundId: "r_1",
      orderId: "o_1",
      shipmentRank: 1,
      serviceDay: DAY,
      openedByIncidentId: null,
      openedAt: NOW,
      outcome: "bring_back",
      source: "adjustment",
      decidedAt: NOW,
      decidedBy: STAFF,
      decidedByName: "Inès Compta",
    });
  });

  it("rapportée après un signalement resté sans réponse : la décision ouverte est répondue, sur la tournée rentrée", async () => {
    const { desk, decisions } = scene({ decisions: [openDecision()] });

    await desk.resolveAfterTheFact("s_1", STAFF, { outcome: "brought_back" });

    expect(decisions.stored("s_1")).toMatchObject({
      openedByIncidentId: "inc_1",
      outcome: "bring_back",
      source: "adjustment",
      decidedAt: NOW,
      decidedBy: STAFF,
    });
  });

  it("commande annulée : l'arrêt se clôt seulement — ni attestation, ni décision, ni fait", async () => {
    const { desk, attestor, rounds, durable, decisions } = scene({ state: "cancelled" });

    const resolved = await desk.resolveAfterTheFact("s_1", STAFF, { outcome: "order_cancelled" });

    expect(resolved.outcome).toBe("order_cancelled");
    expect(closedAtOf(rounds, "s_1")).toBe(NOW);
    expect(attestor.requests).toEqual([]);
    expect(durable.facts).toEqual([]);
    expect(decisions.saves).toEqual([]);
  });

  it("déjà remise au comptoir : l'arrêt se clôt seulement — ni attestation, ni fait", async () => {
    const { desk, attestor, rounds, durable } = scene({ state: "handed_over" });

    await desk.resolveAfterTheFact("s_1", STAFF, { outcome: "already_handed_over" });

    expect(closedAtOf(rounds, "s_1")).toBe(NOW);
    expect(attestor.requests).toEqual([]);
    expect(durable.facts).toEqual([]);
  });

  it("un refus du retrait remonte tel quel, et la tournée n'est pas écrite", async () => {
    const { desk, attestor, rounds } = scene();
    attestor.refuse = true;

    await expect(
      desk.resolveAfterTheFact("s_1", STAFF, {
        outcome: "handed_over",
        handedOverAt: null,
        reason: "Scan raté",
      }),
    ).rejects.toThrow(/pas réglée/u);

    expect(rounds.saved).toEqual([]);
    expect(closedAtOf(rounds, "s_1")).toBeNull();
  });

  it("refuse une tournée jamais partie, avant tout appel au retrait", async () => {
    const { desk, attestor, rounds } = scene({ departed: false });

    await expect(
      desk.resolveAfterTheFact("s_1", STAFF, { outcome: "brought_back" }),
    ).rejects.toBeInstanceOf(StopRoundNeverDepartedError);
    expect(attestor.requests).toEqual([]);
    expect(rounds.saved).toEqual([]);
  });

  it("refuse une commande annulée, avant tout appel au retrait", async () => {
    const { desk, attestor } = scene({ state: "cancelled" });

    await expect(
      desk.resolveAfterTheFact("s_1", STAFF, {
        outcome: "handed_over",
        handedOverAt: null,
        reason: "Scan raté",
      }),
    ).rejects.toBeInstanceOf(StopOrderCancelledError);
    expect(attestor.requests).toEqual([]);
  });

  it("un arrêt inconnu est un 404, sans rien verrouiller", async () => {
    const { desk, log } = scene();

    await expect(
      desk.resolveAfterTheFact("inconnu", STAFF, { outcome: "brought_back" }),
    ).rejects.toBeInstanceOf(StopToResolveNotFoundError);
    expect(log).toEqual([]);
  });
});
