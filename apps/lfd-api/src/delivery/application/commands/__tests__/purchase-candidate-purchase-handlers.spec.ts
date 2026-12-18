import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  authorsKnownAs,
  FixedStaffAuthorDirectory,
} from "../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import { PurchaseBinCandidate } from "../../../domain/entities/purchase-bin-candidate.js";
import { PurchaseVehicleCandidate } from "../../../domain/entities/purchase-vehicle-candidate.js";
import { BinTypeNameTakenError } from "../../../domain/errors/delivery-bin-errors.js";
import { LicensePlateAlreadyInServiceError } from "../../../domain/errors/delivery-errors.js";
import {
  PurchaseCandidateAlreadyPurchasedError,
  PurchaseCandidateArchivedNotPurchasableError,
  PurchaseCandidateNotFoundError,
} from "../../../domain/errors/delivery-purchase-errors.js";
import { AddPurchaseVehicleCandidateToFleetCommand } from "../add-purchase-vehicle-candidate-to-fleet.command.js";
import { AddPurchaseVehicleCandidateToFleetHandler } from "../add-purchase-vehicle-candidate-to-fleet.handler.js";
import { PutPurchaseBinCandidateIntoServiceCommand } from "../put-purchase-bin-candidate-into-service.command.js";
import { PutPurchaseBinCandidateIntoServiceHandler } from "../put-purchase-bin-candidate-into-service.handler.js";
import { binType, InMemoryBinTypes, SPEC } from "./bin-doubles.js";
import { InMemoryVehicles, vehicle } from "./fleet-doubles.js";
import { InMemoryBinCandidates, InMemoryVehicleCandidates } from "./purchase-library-doubles.js";

/** L'achat d'un candidat (`plan-bibliotheque-d-achat.md`, B-D2, lot B6). */

const CREATED = new Date(0);
const NOW = new Date(3_600_000);
const AUTHOR = { staffUserId: "staff_1", name: "", role: "" };
let intentCount = 0;
const nextKey = (): string => `intent_${(intentCount += 1)}`;

function kangoo(): PurchaseVehicleCandidate {
  return PurchaseVehicleCandidate.declare({
    name: "Kangoo L2",
    cargo: { lengthCm: 220, widthCm: 150, heightCm: 125 },
    id: "pvc_1",
    at: CREATED,
    author: AUTHOR,
  });
}

function dupont(): PurchaseBinCandidate {
  return PurchaseBinCandidate.declare({
    name: "Caisse Dupont 50",
    outer: SPEC.outer,
    inner: SPEC.inner,
    isotherm: false,
    maxStack: 6,
    id: "pbc_1",
    at: CREATED,
    author: AUTHOR,
  });
}

function tools() {
  return {
    directory: new FixedStaffAuthorDirectory(
      authorsKnownAs(
        { firstName: "Anne", lastName: "B", staffUserId: "staff_2", role: "admin" },
        "staff_2",
      ),
    ),
    clock: new FixedClock(NOW),
    events: new RecordingPublisher(),
    uow: new DirectUnitOfWork(),
    intents: inMemoryIntents(),
  };
}

function fleetWorld(candidate: PurchaseVehicleCandidate, ...fleet: ReturnType<typeof vehicle>[]) {
  const t = tools();
  const candidates = new InMemoryVehicleCandidates(candidate);
  const vehicles = new InMemoryVehicles(...fleet);
  const handler = new AddPurchaseVehicleCandidateToFleetHandler(
    candidates,
    vehicles,
    t.directory,
    new FixedIdGenerator("veh"),
    t.clock,
    t.events,
    t.uow,
    t.intents,
  );
  return { ...t, candidates, vehicles, handler };
}

describe("AddPurchaseVehicleCandidateToFleetHandler", () => {
  const FLEET_SHEET = {
    name: "Kangoo blanc",
    plate: "AB-123-CD",
    cargo: { lengthCm: 220, widthCm: 150, heightCm: 125 },
  };

  it("fait entrer le véhicule et marque le candidat acheté, deux faits", async () => {
    const w = fleetWorld(kangoo());

    const id = await w.handler.execute(
      new AddPurchaseVehicleCandidateToFleetCommand("pvc_1", FLEET_SHEET, "staff_2", nextKey()),
    );

    expect(w.vehicles.saved.map((v) => [v.id, v.name])).toEqual([[id, "Kangoo blanc"]]);
    const candidate = await w.candidates.load("pvc_1");
    expect(candidate?.purchase).toEqual({ at: NOW, realId: id });
    expect(candidate?.toState().updatedBy).toEqual({
      staffUserId: "staff_2",
      name: "Anne B",
      role: "admin",
    });
    expect(w.events.factTypes()).toEqual([
      "delivery_vehicle.added",
      "delivery_purchase_vehicle_candidate.purchased",
    ]);
  });

  it("rejoué avec la même clé, rend le même véhicule sans rien écrire de plus", async () => {
    const w = fleetWorld(kangoo());
    const command = new AddPurchaseVehicleCandidateToFleetCommand(
      "pvc_1",
      FLEET_SHEET,
      "staff_2",
      nextKey(),
    );

    const first = await w.handler.execute(command);
    const replayed = await w.handler.execute(command);

    expect(replayed).toBe(first);
    expect(w.vehicles.saved).toHaveLength(1);
  });

  it("refuse un second achat sous une autre clé, sans créer de véhicule", async () => {
    const w = fleetWorld(kangoo());
    await w.handler.execute(
      new AddPurchaseVehicleCandidateToFleetCommand("pvc_1", FLEET_SHEET, "staff_2", nextKey()),
    );

    await expect(
      w.handler.execute(
        new AddPurchaseVehicleCandidateToFleetCommand(
          "pvc_1",
          { ...FLEET_SHEET, plate: null },
          "staff_2",
          nextKey(),
        ),
      ),
    ).rejects.toThrow(PurchaseCandidateAlreadyPurchasedError);
    expect(w.vehicles.saved).toHaveLength(1);
  });

  it("refuse un candidat archivé : ni véhicule, ni fait", async () => {
    const archived = kangoo();
    archived.archive(CREATED, AUTHOR);
    const w = fleetWorld(archived);

    await expect(
      w.handler.execute(
        new AddPurchaseVehicleCandidateToFleetCommand("pvc_1", FLEET_SHEET, "staff_2", nextKey()),
      ),
    ).rejects.toThrow(PurchaseCandidateArchivedNotPurchasableError);
    expect(w.vehicles.saved).toHaveLength(0);
    expect(w.events.factTypes()).toEqual([]);
  });

  it("garde les refus de la flotte : une plaque déjà en service ne marque rien", async () => {
    const w = fleetWorld(kangoo(), vehicle("veh_old", "Ancien", "AB-123-CD"));

    await expect(
      w.handler.execute(
        new AddPurchaseVehicleCandidateToFleetCommand("pvc_1", FLEET_SHEET, "staff_2", nextKey()),
      ),
    ).rejects.toThrow(LicensePlateAlreadyInServiceError);
    expect(w.candidates.saved).toHaveLength(0);
  });

  it("refuse un candidat inconnu", async () => {
    const w = fleetWorld(kangoo());

    await expect(
      w.handler.execute(
        new AddPurchaseVehicleCandidateToFleetCommand("pvc_x", FLEET_SHEET, "staff_2", nextKey()),
      ),
    ).rejects.toThrow(PurchaseCandidateNotFoundError);
  });
});

function binWorld(candidate: PurchaseBinCandidate, ...catalogue: ReturnType<typeof binType>[]) {
  const t = tools();
  const candidates = new InMemoryBinCandidates(candidate);
  const types = new InMemoryBinTypes(...catalogue);
  const handler = new PutPurchaseBinCandidateIntoServiceHandler(
    candidates,
    types,
    t.directory,
    new FixedIdGenerator("bt"),
    t.clock,
    t.events,
    t.uow,
    t.intents,
  );
  return { ...t, candidates, types, handler };
}

describe("PutPurchaseBinCandidateIntoServiceHandler", () => {
  const BIN_SHEET = { ...SPEC, name: "Dupont 50" };

  it("fait entrer le type et marque le candidat acheté", async () => {
    const w = binWorld(dupont());

    const id = await w.handler.execute(
      new PutPurchaseBinCandidateIntoServiceCommand("pbc_1", BIN_SHEET, "staff_2", nextKey()),
    );

    expect(w.types.saved.map((t) => t.id)).toEqual([id]);
    expect((await w.candidates.load("pbc_1"))?.purchase).toEqual({ at: NOW, realId: id });
    expect(w.events.factTypes()).toEqual([
      "delivery_bin_type.added",
      "delivery_purchase_bin_candidate.purchased",
    ]);
  });

  it("refuse un candidat archivé : aucun type créé", async () => {
    const archived = dupont();
    archived.archive(CREATED, AUTHOR);
    const w = binWorld(archived);

    await expect(
      w.handler.execute(
        new PutPurchaseBinCandidateIntoServiceCommand("pbc_1", BIN_SHEET, "staff_2", nextKey()),
      ),
    ).rejects.toThrow(PurchaseCandidateArchivedNotPurchasableError);
    expect(w.types.saved).toHaveLength(0);
  });

  it("garde les refus du catalogue : un nom en service ne marque rien", async () => {
    const w = binWorld(dupont(), binType("bt_old", "Dupont 50"));

    await expect(
      w.handler.execute(
        new PutPurchaseBinCandidateIntoServiceCommand("pbc_1", BIN_SHEET, "staff_2", nextKey()),
      ),
    ).rejects.toThrow(BinTypeNameTakenError);
    expect(w.candidates.saved).toHaveLength(0);
  });
});
