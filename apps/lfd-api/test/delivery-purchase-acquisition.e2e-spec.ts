/**
 * E2E de l'**achat d'un candidat** — « Ajouter à la flotte », « Mettre en
 * service » (`documentation/livraisons/chargement/plan-bibliotheque-d-achat.md`,
 * B-D2 et B-D6, lot B6).
 *
 * Ce que seul l'e2e prouve : le réel et le candidat écrits ensemble (et rien
 * quand l'un est refusé), les colonnes d'achat relues et leur CHECK, les faits
 * en base, et les DEUX droits relus en base — celui du simulateur et celui de
 * la flotte.
 */
import type { CreatedIdResponse } from "@lfd/contracts";
import type {
  BinTypesView,
  StaffAction,
  StaffResource,
  PurchaseBinCandidatesView,
  PurchaseVehicleCandidatesView,
  VehiclesView,
} from "@lfd/backoffice-contracts";
import { checkJournalFact } from "@lfd/backoffice-contracts/journal-facts";

import { ADMIN_VERIFIER_OVERRIDE, admin, VEHICLES } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const LIBRARY_VEHICLES = "/admin/delivery/library/vehicles";
const LIBRARY_BINS = "/admin/delivery/library/bins";
const REAL_BINS = "/admin/delivery/bins";

const KANGOO = {
  name: "Kangoo L2",
  cargo: { lengthCm: 220, widthCm: 150, heightCm: 125 },
  wheelArches: null,
  reference: "KL2-2026",
  purchaseUrl: null,
  priceCentsExclVat: 2_500_000,
};

/** La fiche du véhicule réel, pré-remplie du candidat et complétée. */
const FLEET_KANGOO = { name: "Kangoo blanc", plate: "GH-404-KL", cargo: KANGOO.cargo };

const CAISSE = {
  name: "Caisse Dupont 50",
  outer: { lengthMm: 600, widthMm: 400, heightMm: 300 },
  inner: { lengthMm: 560, widthMm: 360, heightMm: 270 },
  isotherm: false,
  maxStack: 5,
  supplier: "Dupont",
  reference: null,
  purchaseUrl: null,
  unitPriceCentsExclVat: 1_290,
};

const SERVICE_CAISSE = {
  name: "Dupont 50",
  outer: CAISSE.outer,
  inner: CAISSE.inner,
  isotherm: false,
  maxStack: 5,
  divisible: false,
};

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function code(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ readonly code: string }>(response).code;
}

async function declare(path: string, body: object): Promise<string> {
  const response = await admin(ctx).post(path).send(body).expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

/** Une fiche `support` qui n'a, par dérogation, que les droits nommés. */
async function staffWith(
  sub: string,
  grants: readonly { readonly resource: StaffResource; readonly action: StaffAction }[],
): Promise<ReturnType<E2eContext["asSub"]>> {
  const row = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: sub,
      email: `${sub}@lfc.test`,
      role: "support",
      status: "active",
      auth0Id: sub,
    },
  });
  for (const grant of grants) {
    await ctx.prisma.staffPermissionOverride.create({
      data: { staffUserId: row.id, ...grant, effect: "allow" },
    });
  }
  return ctx.asSub(sub);
}

const SIMULATOR = [
  { resource: "delivery_rounds", action: "read" },
  { resource: "delivery_rounds", action: "write" },
] as const;
const FLEET = [
  { resource: "delivery_settings", action: "read" },
  { resource: "delivery_settings", action: "write" },
] as const;

describe("« Ajouter à la flotte »", () => {
  it("crée le véhicule et marque le candidat acheté, qui reste dans la bibliothèque", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);

    const response = await admin(ctx)
      .post(`${LIBRARY_VEHICLES}/${candidateId}/add-to-fleet`)
      .set(INTENT_KEY, freshIntent())
      .send(FLEET_KANGOO)
      .expect(201);
    const vehicleId = jsonBody<CreatedIdResponse>(response).id;

    const fleet = jsonBody<VehiclesView>(await admin(ctx).get(VEHICLES).expect(200));
    expect(fleet.vehicles.map((v) => [v.id, v.name])).toEqual([[vehicleId, "Kangoo blanc"]]);
    const library = jsonBody<PurchaseVehicleCandidatesView>(
      await admin(ctx).get(LIBRARY_VEHICLES).expect(200),
    );
    expect(library.candidates).toHaveLength(1);
    expect(library.candidates[0]).toMatchObject({
      id: candidateId,
      name: "Kangoo L2",
      purchasedVehicleId: vehicleId,
      archivedAt: null,
    });
    expect(library.candidates[0]?.purchasedAt).not.toBeNull();

    const facts = await ctx.prisma.activityEvent.findMany({
      where: {
        type: { in: ["delivery_vehicle.added", "delivery_purchase_vehicle_candidate.purchased"] },
      },
      orderBy: { id: "asc" },
      select: { type: true, payload: true },
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "delivery_vehicle.added",
      "delivery_purchase_vehicle_candidate.purchased",
    ]);
    for (const fact of facts) {
      expect(checkJournalFact(fact.type, fact.payload)).toBeNull();
    }
  });

  it("refuse un second achat (409), sans second véhicule", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);
    const path = `${LIBRARY_VEHICLES}/${candidateId}/add-to-fleet`;
    await admin(ctx).post(path).set(INTENT_KEY, freshIntent()).send(FLEET_KANGOO).expect(201);

    const again = await admin(ctx)
      .post(path)
      .set(INTENT_KEY, freshIntent())
      .send({ ...FLEET_KANGOO, plate: null })
      .expect(409);

    expect(code(again)).toBe("delivery.purchase_vehicle_candidate_already_purchased");
    const fleet = jsonBody<VehiclesView>(await admin(ctx).get(VEHICLES).expect(200));
    expect(fleet.vehicles).toHaveLength(1);
  });

  it("refuse un candidat archivé (409)", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);
    await admin(ctx).post(`${LIBRARY_VEHICLES}/${candidateId}/archive`).expect(204);

    const refused = await admin(ctx)
      .post(`${LIBRARY_VEHICLES}/${candidateId}/add-to-fleet`)
      .set(INTENT_KEY, freshIntent())
      .send(FLEET_KANGOO)
      .expect(409);

    expect(code(refused)).toBe("delivery.purchase_vehicle_candidate_archived_not_purchasable");
  });

  it("une plaque déjà en service refuse tout : le candidat n'est pas marqué", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);
    await admin(ctx).post(VEHICLES).set(INTENT_KEY, freshIntent()).send(FLEET_KANGOO).expect(201);

    await admin(ctx)
      .post(`${LIBRARY_VEHICLES}/${candidateId}/add-to-fleet`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...FLEET_KANGOO, name: "Autre" })
      .expect(409);

    const row = await ctx.prisma.deliveryPurchaseVehicleCandidate.findUniqueOrThrow({
      where: { id: candidateId },
    });
    expect([row.purchasedAt, row.purchasedVehicleId]).toEqual([null, null]);
  });
});

describe("« Mettre en service »", () => {
  it("rejoué avec la même clé, rend le même type sans rien écrire", async () => {
    const candidateId = await declare(LIBRARY_BINS, CAISSE);
    const key = freshIntent();
    const path = `${LIBRARY_BINS}/${candidateId}/put-into-service`;

    const first = await admin(ctx).post(path).set(INTENT_KEY, key).send(SERVICE_CAISSE);
    const second = await admin(ctx).post(path).set(INTENT_KEY, key).send(SERVICE_CAISSE);

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(jsonBody<CreatedIdResponse>(second).id).toBe(jsonBody<CreatedIdResponse>(first).id);
  });

  it("crée le type de bac et marque le candidat", async () => {
    const candidateId = await declare(LIBRARY_BINS, CAISSE);

    const response = await admin(ctx)
      .post(`${LIBRARY_BINS}/${candidateId}/put-into-service`)
      .set(INTENT_KEY, freshIntent())
      .send(SERVICE_CAISSE)
      .expect(201);
    const binTypeId = jsonBody<CreatedIdResponse>(response).id;

    const catalogue = jsonBody<BinTypesView>(await admin(ctx).get(REAL_BINS).expect(200));
    expect(catalogue.types.map((t) => t.id)).toEqual([binTypeId]);
    const library = jsonBody<PurchaseBinCandidatesView>(
      await admin(ctx).get(LIBRARY_BINS).expect(200),
    );
    expect(library.candidates[0]).toMatchObject({ purchasedBinTypeId: binTypeId });

    const again = await admin(ctx)
      .post(`${LIBRARY_BINS}/${candidateId}/put-into-service`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...SERVICE_CAISSE, name: "Dupont 50 bis" })
      .expect(409);
    expect(code(again)).toBe("delivery.purchase_bin_candidate_already_purchased");
  });
});

describe("les deux droits (B-D6)", () => {
  it("le droit du simulateur seul ne crée pas un véhicule (403)", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);
    const simulator = await staffWith("staff-simulator", SIMULATOR);

    await simulator
      .post(`${LIBRARY_VEHICLES}/${candidateId}/add-to-fleet`)
      .set(INTENT_KEY, freshIntent())
      .send(FLEET_KANGOO)
      .expect(403);
    await simulator
      .post(`${LIBRARY_BINS}/${await declare(LIBRARY_BINS, CAISSE)}/put-into-service`)
      .set(INTENT_KEY, freshIntent())
      .send(SERVICE_CAISSE)
      .expect(403);
  });

  it("le droit de la flotte seul n'achète pas un candidat (403)", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);
    const fleetKeeper = await staffWith("staff-fleet", FLEET);

    await fleetKeeper
      .post(`${LIBRARY_VEHICLES}/${candidateId}/add-to-fleet`)
      .set(INTENT_KEY, freshIntent())
      .send(FLEET_KANGOO)
      .expect(403);
  });

  it("les deux ensemble achètent", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);
    const both = await staffWith("staff-both", [...SIMULATOR, ...FLEET]);

    await both
      .post(`${LIBRARY_VEHICLES}/${candidateId}/add-to-fleet`)
      .set(INTENT_KEY, freshIntent())
      .send(FLEET_KANGOO)
      .expect(201);
  });
});

describe("la migration", () => {
  it("le CHECK refuse une date d'achat sans réel", async () => {
    const candidateId = await declare(LIBRARY_VEHICLES, KANGOO);

    await expect(
      ctx.prisma.$executeRawUnsafe(
        `UPDATE "delivery"."delivery_purchase_vehicle_candidate" SET "purchased_at" = now() WHERE "id" = $1`,
        candidateId,
      ),
    ).rejects.toThrow(/delivery_purchase_vehicle_candidate_purchase_all_or_none/u);
  });
});
