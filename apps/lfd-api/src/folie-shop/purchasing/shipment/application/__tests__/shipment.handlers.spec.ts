import type { StaffNotice } from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import { StaffNotifier } from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import {
  DAYS,
  departedShipment,
  plannedShipment,
  shippable,
} from "../../domain/entities/__tests__/shipment-fixtures.js";
import {
  OrderItemNotFoundError,
  OrderNotShippableError,
  ShipmentDayInFutureError,
  ShipmentDestinationNotWarehouseError,
  ShipmentEmptyError,
  ShipmentExceedsOrderError,
  ShipmentLineNotFoundError,
  ShipmentNotFoundError,
  ShipmentStatusError,
} from "../../domain/errors/shipment-errors.js";
import {
  ShipmentReader,
  type ShipmentDetail,
  type ShipmentRecord,
} from "../../domain/ports/shipment.reader.js";
import { CancelShipmentCommand, CancelShipmentHandler } from "../cancel-shipment.js";
import {
  ChangeShipmentDestinationCommand,
  ChangeShipmentDestinationHandler,
} from "../change-shipment-destination.js";
import { ChangeShipmentEtaCommand, ChangeShipmentEtaHandler } from "../change-shipment-eta.js";
import {
  ChangeShipmentDetailsCommand,
  ChangeShipmentDetailsHandler,
} from "../change-shipment-details.js";
import {
  DeclareShipmentLostCommand,
  DeclareShipmentLostHandler,
} from "../declare-shipment-lost.js";
import { GetShipmentHandler, GetShipmentQuery } from "../get-shipment.js";
import { ListShipmentsHandler, ListShipmentsQuery } from "../list-shipments.js";
import { PlanShipmentCommand, PlanShipmentHandler } from "../plan-shipment.js";
import {
  RecordShipmentArrivalCommand,
  RecordShipmentArrivalHandler,
} from "../record-shipment-arrival.js";
import {
  RecordShipmentDepartureCommand,
  RecordShipmentDepartureHandler,
} from "../record-shipment-departure.js";
import { SetShipmentLineCommand, SetShipmentLineHandler } from "../set-shipment-line.js";
import { RemoveShipmentLineCommand, RemoveShipmentLineHandler } from "../remove-shipment-line.js";
import { LATENESS_SWEEP_BATCH, SweepLateShipmentsHandler } from "../sweep-late-shipments.js";
import { shipmentWorld, type ShipmentWorld } from "./shipment-doubles.js";
import { KnownArticles } from "../../../../catalogue/channels/__tests__/known-articles.js";

const facts = (w: ShipmentWorld) => w.journal.facts.map((fact) => [fact.type, fact.payload]);

describe("PlanShipmentHandler", () => {
  const plan = (w: ShipmentWorld) =>
    new PlanShipmentHandler(w.shipments, w.warehouses, w.journal, w.uow, w.ids, w.clock, w.intents);
  const payload = {
    reference: "MSKU-1",
    carrier: "Maersk",
    destinationLocationId: "wh-1",
    expectedArrivalOn: DAYS.expected,
  };

  it("ouvre le conteneur une fois par intention", async () => {
    const w = shipmentWorld();
    w.warehouses.names.set("wh-1", "Entrepôt de Lyon");
    const command = new PlanShipmentCommand(payload, "staff-1", "k-1");
    const id = await plan(w).execute(command);
    expect(await plan(w).execute(command)).toBe(id);
    expect(w.shipments.rows.size).toBe(1);
    expect(facts(w)).toEqual([
      [
        "folie_shop_shipment.planned",
        { subjectLabel: "MSKU-1", destinationId: "wh-1", expectedArrivalOn: DAYS.expected },
      ],
    ]);
  });

  it("refuse une destination que le stock ne connaît pas comme entrepôt", async () => {
    const w = shipmentWorld();
    await expect(
      plan(w).execute(new PlanShipmentCommand(payload, "staff-1", "k-1")),
    ).rejects.toBeInstanceOf(ShipmentDestinationNotWarehouseError);
    expect(w.shipments.rows.size).toBe(0);
  });
});

describe("SetShipmentLineHandler", () => {
  const set = (w: ShipmentWorld, orderItemId: string, pieces: number) =>
    new SetShipmentLineHandler(w.shipments, w.items, w.journal, w.uow).execute(
      new SetShipmentLineCommand("sh-1", orderItemId, pieces),
    );

  it("pose la ligne, cite la commande, et ne réécrit pas la même quantité", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment());
    w.items.items.set("it-1", shippable());
    await set(w, "it-1", 40);
    await set(w, "it-1", 40);
    expect(w.shipments.saves).toBe(1);
    expect(facts(w)).toEqual([
      [
        "folie_shop_shipment.line_set",
        {
          subjectLabel: "MSKU-1234565",
          orderItemId: "it-1",
          order: "PO-2000-0001",
          sku: "MUG",
          pieces: 40,
        },
      ],
    ]);
  });

  it("refuse un article inconnu et un dépassement", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment());
    w.items.items.set("it-1", shippable({ shippedElsewhere: 90 }));
    await expect(set(w, "it-9", 1)).rejects.toBeInstanceOf(OrderItemNotFoundError);
    await expect(set(w, "it-1", 11)).rejects.toBeInstanceOf(ShipmentExceedsOrderError);
    expect(w.shipments.saves).toBe(0);
  });
});

describe("les gestes datés", () => {
  it("constatent départ, nouvelle prévision et arrivée, au jour de Paris", async () => {
    const w = shipmentWorld();
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    w.shipments.seed(shipment);
    const ports = [w.shipments, w.journal, w.uow] as const;
    await new RecordShipmentDepartureHandler(...ports, w.clock).execute(
      new RecordShipmentDepartureCommand("sh-1", DAYS.departure),
    );
    await new ChangeShipmentEtaHandler(...ports).execute(
      new ChangeShipmentEtaCommand("sh-1", DAYS.expected),
    );
    await new RecordShipmentArrivalHandler(...ports, w.clock).execute(
      new RecordShipmentArrivalCommand("sh-1", DAYS.today),
    );
    const subjectLabel = "MSKU-1234565";
    expect(facts(w)).toEqual([
      ["folie_shop_shipment.departed", { subjectLabel, departedOn: DAYS.departure }],
      ["folie_shop_shipment.eta_changed", { subjectLabel, from: null, to: DAYS.expected }],
      ["folie_shop_shipment.arrived", { subjectLabel, arrivedOn: DAYS.today }],
    ]);
  });

  it("change la destination en disant l'ancienne", async () => {
    const w = shipmentWorld();
    w.shipments.seed(departedShipment());
    w.warehouses.names.set("wh-2", "Entrepôt de Porto");
    await new ChangeShipmentDestinationHandler(w.shipments, w.warehouses, w.journal, w.uow).execute(
      new ChangeShipmentDestinationCommand("sh-1", "wh-2"),
    );
    expect(w.journal.facts[0]?.payload).toMatchObject({ from: "wh-1", to: "wh-2" });
  });

  it("rend 404 pour un conteneur inconnu", async () => {
    const w = shipmentWorld();
    await expect(
      new CancelShipmentHandler(w.shipments, w.journal, w.uow).execute(
        new CancelShipmentCommand("sh-9"),
      ),
    ).rejects.toBeInstanceOf(ShipmentNotFoundError);
  });
});

describe("SweepLateShipmentsHandler", () => {
  const sweep = (w: ShipmentWorld) => new SweepLateShipmentsHandler(w.late, w.bell, w.clock);
  const late = {
    id: "sh-1",
    reference: "MSKU-1",
    carrier: "Maersk",
    expectedArrivalOn: DAYS.expected,
  };

  it("sonne une fois par conteneur et par date prévue", async () => {
    const w = shipmentWorld();
    w.late.late.push(late);
    expect(await sweep(w).execute()).toEqual({ noticed: 1 });
    expect(await sweep(w).execute()).toEqual({ noticed: 0 });
    expect(w.late.asked).toEqual([DAYS.today, DAYS.today]);
    expect(w.bell.notices).toHaveLength(1);
    expect(w.bell.notices[0]).toMatchObject({
      subject: "Conteneur MSKU-1 en retard",
      audience: "folie_shop_purchasing:write",
      idempotencyKey: `notification:folie_shop.shipment_late:sh-1:${DAYS.expected}`,
    });
    expect(w.bell.notices[0]?.body).toContain("prévu le 10/02/2000");
  });

  it("sonne de nouveau pour une date repoussée puis dépassée", async () => {
    const w = shipmentWorld();
    w.late.late.push(late);
    await sweep(w).execute();
    w.late.late.splice(0, 1, { ...late, expectedArrivalOn: DAYS.arrival });
    expect(await sweep(w).execute()).toEqual({ noticed: 1 });
    expect(new Set(w.bell.notices.map((notice) => notice.idempotencyKey)).size).toBe(2);
  });
});

describe("l'arrivée prévue : un fait seulement si la date change", () => {
  const eta = (w: ShipmentWorld, on: string) =>
    new ChangeShipmentEtaHandler(w.shipments, w.journal, w.uow).execute(
      new ChangeShipmentEtaCommand("sh-1", on),
    );

  it("redite à l'identique, elle n'écrit rien et ne trace rien", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment({ expectedArrivalOn: DAYS.expected }));
    await eta(w, DAYS.expected);
    expect(w.shipments.saves).toBe(0);
    expect(w.journal.types()).toEqual([]);
  });

  it("chaque changement dit l'ancienne et la nouvelle date, dans l'ordre", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment({ expectedArrivalOn: DAYS.expected }));
    await eta(w, DAYS.arrival);
    await eta(w, DAYS.arrival);
    await eta(w, DAYS.expected);
    expect(facts(w)).toEqual([
      [
        "folie_shop_shipment.eta_changed",
        { subjectLabel: "MSKU-1234565", from: DAYS.expected, to: DAYS.arrival },
      ],
      [
        "folie_shop_shipment.eta_changed",
        { subjectLabel: "MSKU-1234565", from: DAYS.arrival, to: DAYS.expected },
      ],
    ]);
  });

  it("refuse un jour inventé ou un conteneur arrivé, sans rien écrire ni tracer", async () => {
    const w = shipmentWorld();
    const arrived = departedShipment();
    arrived.arrive(DAYS.arrival, DAYS.today);
    w.shipments.seed(arrived);
    const before = w.shipments.rows.get("sh-1");
    await expect(eta(w, DAYS.expected)).rejects.toBeInstanceOf(ShipmentStatusError);
    expect(w.shipments.rows.get("sh-1")).toEqual(before);
    expect(w.journal.types()).toEqual([]);
  });
});

describe("les refus de transition ne laissent aucune trace", () => {
  it("annuler un conteneur en route est refusé : rien écrit, rien tracé", async () => {
    const w = shipmentWorld();
    w.shipments.seed(departedShipment());
    const before = w.shipments.rows.get("sh-1");
    await expect(
      new CancelShipmentHandler(w.shipments, w.journal, w.uow).execute(
        new CancelShipmentCommand("sh-1"),
      ),
    ).rejects.toBeInstanceOf(ShipmentStatusError);
    expect(w.shipments.rows.get("sh-1")).toEqual(before);
    expect(w.journal.types()).toEqual([]);
  });

  it("annuler ou déclarer perdu deux fois ne trace qu'une fois", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment());
    const cancel = () =>
      new CancelShipmentHandler(w.shipments, w.journal, w.uow).execute(
        new CancelShipmentCommand("sh-1"),
      );
    await cancel();
    await cancel();
    expect(w.journal.types()).toEqual(["folie_shop_shipment.cancelled"]);

    const lost = shipmentWorld();
    lost.shipments.seed(departedShipment());
    const declare = () =>
      new DeclareShipmentLostHandler(lost.shipments, lost.journal, lost.uow).execute(
        new DeclareShipmentLostCommand("sh-1"),
      );
    await declare();
    await declare();
    expect(lost.journal.types()).toEqual(["folie_shop_shipment.lost"]);
    expect(lost.shipments.saves).toBe(1);
  });

  it("partir sans rien emporter est refusé", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment());
    await expect(
      new RecordShipmentDepartureHandler(w.shipments, w.journal, w.uow, w.clock).execute(
        new RecordShipmentDepartureCommand("sh-1", DAYS.departure),
      ),
    ).rejects.toBeInstanceOf(ShipmentEmptyError);
    expect(w.journal.types()).toEqual([]);
    expect(w.shipments.saves).toBe(0);
  });

  it("le départ redit ne trace rien, corrigé il le dit", async () => {
    const w = shipmentWorld();
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    w.shipments.seed(shipment);
    const depart = (on: string) =>
      new RecordShipmentDepartureHandler(w.shipments, w.journal, w.uow, w.clock).execute(
        new RecordShipmentDepartureCommand("sh-1", on),
      );
    await depart(DAYS.departure);
    await depart(DAYS.departure);
    await depart("2000-01-11");
    expect(w.journal.facts.map((fact) => fact.payload)).toEqual([
      { subjectLabel: "MSKU-1234565", departedOn: DAYS.departure },
      { subjectLabel: "MSKU-1234565", departedOn: "2000-01-11" },
    ]);
  });

  it("retirer la dernière ligne d'un conteneur en route, ou une ligne absente, est refusé", async () => {
    const w = shipmentWorld();
    w.shipments.seed(departedShipment());
    const remove = (orderItemId: string) =>
      new RemoveShipmentLineHandler(w.shipments, w.journal, w.uow).execute(
        new RemoveShipmentLineCommand("sh-1", orderItemId),
      );
    await expect(remove("it-1")).rejects.toBeInstanceOf(ShipmentEmptyError);
    await expect(remove("it-9")).rejects.toBeInstanceOf(ShipmentLineNotFoundError);
    expect(w.shipments.saves).toBe(0);
    expect(w.journal.types()).toEqual([]);
  });

  it("le formulaire réenregistré sans changement ne trace rien", async () => {
    const w = shipmentWorld();
    w.shipments.seed(plannedShipment({ carrier: "Maersk" }));
    const change = (reference: string, carrier: string | null) =>
      new ChangeShipmentDetailsHandler(w.shipments, w.journal, w.uow).execute(
        new ChangeShipmentDetailsCommand("sh-1", reference, carrier),
      );
    await change(" MSKU-1234565 ", "Maersk ");
    expect(w.journal.types()).toEqual([]);
    await change("MSKU-1234565", null);
    expect(w.journal.types()).toEqual(["folie_shop_shipment.details_changed"]);
  });

  it("monte une ligne seulement tant que la commande est en cours, la baisse toujours", async () => {
    const w = shipmentWorld();
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    w.shipments.seed(shipment);
    w.items.items.set("it-1", shippable({ orderStatus: "closed" }));
    const set = (pieces: number) =>
      new SetShipmentLineHandler(w.shipments, w.items, w.journal, w.uow).execute(
        new SetShipmentLineCommand("sh-1", "it-1", pieces),
      );
    await expect(set(41)).rejects.toBeInstanceOf(OrderNotShippableError);
    expect(w.journal.types()).toEqual([]);
    await set(39);
    expect(w.journal.facts[0]?.payload).toMatchObject({ pieces: 39 });
  });
});

describe("le jour de Paris au minuit de Paris", () => {
  const depart = (w: ShipmentWorld, on: string) =>
    new RecordShipmentDepartureHandler(w.shipments, w.journal, w.uow, w.clock).execute(
      new RecordShipmentDepartureCommand("sh-1", on),
    );
  const loaded = () => {
    const w = shipmentWorld();
    const shipment = plannedShipment();
    shipment.setLine(shippable(), 40);
    w.shipments.seed(shipment);
    return w;
  };

  // En hiver, 23:00 UTC est minuit à Paris : le lendemain y est déjà aujourd'hui.
  it("hiver : une minute avant minuit de Paris, demain est refusé ; à minuit, il est permis", async () => {
    const w = loaded();
    w.clock.set(new Date("2000-03-01T22:59:59.000Z"));
    await expect(depart(w, "2000-03-02")).rejects.toBeInstanceOf(ShipmentDayInFutureError);
    w.clock.set(new Date("2000-03-01T23:00:00.000Z"));
    await depart(w, "2000-03-02");
    expect(w.shipments.rows.get("sh-1")?.departedOn).toBe("2000-03-02");
  });

  // En été, c'est 22:00 UTC : une heure plus tôt qu'en hiver.
  it("été : minuit de Paris tombe à 22:00 UTC", async () => {
    const w = loaded();
    w.clock.set(new Date("2000-07-01T21:59:59.000Z"));
    await expect(depart(w, "2000-07-02")).rejects.toBeInstanceOf(ShipmentDayInFutureError);
    w.clock.set(new Date("2000-07-01T22:00:00.000Z"));
    await depart(w, "2000-07-02");
    expect(w.shipments.rows.get("sh-1")?.status).toBe("in_transit");
  });
});

describe("SweepLateShipmentsHandler : les cas limites", () => {
  const late = { id: "sh-1", reference: "MSKU-1", carrier: null, expectedArrivalOn: DAYS.expected };

  it("demande les retards au jour de Paris, pas au jour UTC", async () => {
    const w = shipmentWorld();
    w.clock.set(new Date("2000-03-01T23:30:00.000Z"));
    await new SweepLateShipmentsHandler(w.late, w.bell, w.clock).execute();
    expect(w.late.asked).toEqual(["2000-03-02"]);
  });

  it("n'écrit pas de parenthèses vides quand le transporteur est inconnu", async () => {
    const w = shipmentWorld();
    w.late.late.push(late);
    await new SweepLateShipmentsHandler(w.late, w.bell, w.clock).execute();
    expect(w.bell.notices[0]?.body).toContain("Le conteneur MSKU-1 était prévu le 10/02/2000");
    expect(w.bell.notices[0]?.body).not.toContain("()");
  });

  it("borne un passage, la nuit suivante reprend le reste", async () => {
    const w = shipmentWorld();
    for (let index = 0; index <= LATENESS_SWEEP_BATCH; index += 1) {
      w.late.late.push({ ...late, id: `sh-${index}`, reference: `MSKU-${index}` });
    }
    const sweep = new SweepLateShipmentsHandler(w.late, w.bell, w.clock);
    expect(await sweep.execute()).toEqual({ noticed: LATENESS_SWEEP_BATCH });
    expect(await sweep.execute()).toEqual({ noticed: 1 });
    expect(await sweep.execute()).toEqual({ noticed: 0 });
    expect(new Set(w.bell.notices.map((notice) => notice.idempotencyKey)).size).toBe(
      LATENESS_SWEEP_BATCH + 1,
    );
  });

  // L'avis d'abord, la marque ensuite : une cloche en panne ne doit pas marquer
  // le retard comme dit, sinon il ne sonnerait jamais.
  it("une panne de la cloche ne marque pas le retard : la nuit suivante le dit", async () => {
    class FlakyBell extends StaffNotifier {
      readonly notices: StaffNotice[] = [];
      broken = true;

      notify(notices: readonly StaffNotice[]): Promise<void> {
        if (this.broken) {
          return Promise.reject(new Error("cloche en panne"));
        }
        this.notices.push(...notices);
        return Promise.resolve();
      }
    }
    const w = shipmentWorld();
    const bell = new FlakyBell();
    w.late.late.push(late);
    const sweep = new SweepLateShipmentsHandler(w.late, bell, w.clock);
    await expect(sweep.execute()).rejects.toThrow("cloche en panne");
    expect(w.late.marks.size).toBe(0);
    bell.broken = false;
    expect(await sweep.execute()).toEqual({ noticed: 1 });
    expect(bell.notices).toHaveLength(1);
  });

  // Un autre passage a marqué entre-temps : l'avis rejoué est dédoublonné par sa
  // clé, et ce passage ne le compte pas.
  it("ne compte pas un retard qu'un passage concurrent a marqué", async () => {
    const w = shipmentWorld();
    w.late.late.push(late);
    w.late.marks.add(`${late.id}:${late.expectedArrivalOn}`);
    w.late.unnoticed = () => Promise.resolve([late]);
    expect(await new SweepLateShipmentsHandler(w.late, w.bell, w.clock).execute()).toEqual({
      noticed: 0,
    });
    expect(w.bell.notices[0]?.idempotencyKey).toBe(
      `notification:folie_shop.shipment_late:sh-1:${DAYS.expected}`,
    );
  });
});

describe("la lecture des conteneurs : le retard se déduit au jour de Paris", () => {
  const record = (overrides: Partial<ShipmentRecord>): ShipmentRecord => ({
    id: "sh-1",
    reference: "MSKU-1",
    carrier: null,
    destinationLocationId: "wh-1",
    status: "in_transit",
    departedOn: DAYS.departure,
    expectedArrivalOn: DAYS.expected,
    arrivedOn: null,
    pieces: 40,
    ...overrides,
  });

  class StubShipments extends ShipmentReader {
    constructor(private readonly records: readonly ShipmentRecord[]) {
      super();
    }

    list(): Promise<readonly ShipmentRecord[]> {
      return Promise.resolve(this.records);
    }

    one(id: string): Promise<ShipmentDetail | null> {
      const found = this.records.find((candidate) => candidate.id === id);
      return Promise.resolve(
        found === undefined ? null : { ...found, lines: [], packingLists: [] },
      );
    }
  }

  it("en retard le lendemain de la date prévue seulement, jamais annulé, perdu ou arrivé", async () => {
    const w = shipmentWorld();
    const records = [
      record({ id: "a", expectedArrivalOn: "2000-03-02" }),
      record({ id: "b", expectedArrivalOn: DAYS.today }),
      record({ id: "c", expectedArrivalOn: "2000-02-29" }),
      record({ id: "d", expectedArrivalOn: null }),
      record({ id: "e", status: "cancelled" }),
      record({ id: "f", status: "lost" }),
      record({ id: "g", status: "arrived", arrivedOn: DAYS.arrival }),
      record({ id: "h", status: "planned", departedOn: null }),
    ];
    // 23:30 UTC le 1er mars : il est déjà le 2 à Paris, « aujourd'hui » vaut le 2.
    w.clock.set(new Date("2000-03-01T23:30:00.000Z"));
    const listed = await new ListShipmentsHandler(new StubShipments(records), w.clock).execute(
      new ListShipmentsQuery([]),
    );
    expect(Object.fromEntries(listed.map(({ id, late }) => [id, late]))).toEqual({
      a: false,
      b: true,
      c: true,
      d: false,
      e: false,
      f: false,
      g: false,
      h: true,
    });
  });

  it("rend 404 pour un conteneur inconnu, et la même déduction pour un conteneur", async () => {
    const w = shipmentWorld();
    const reader = new StubShipments([record({ id: "c", expectedArrivalOn: "2000-02-29" })]);
    const handler = new GetShipmentHandler(reader, w.clock, new KnownArticles());
    await expect(handler.execute(new GetShipmentQuery("sh-9"))).rejects.toBeInstanceOf(
      ShipmentNotFoundError,
    );
    expect(await handler.execute(new GetShipmentQuery("c"))).toMatchObject({ late: true });
  });
});
