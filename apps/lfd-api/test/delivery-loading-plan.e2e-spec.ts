/**
 * **Le plan de chargement v1** (plan de tournée, lot 4 bis, L4b-C7, v2-5,
 * tranche D) — sur le vrai Postgres : l'ordre inverse de la tournée, le bac
 * partagé en haut de la pile du premier arrêt, les bacs annulés exclus, le
 * volume face au véhicule, le plan vide lisible, et le droit `delivery_loading`.
 */
import type { CreatedIdResponse } from "@lfd/contracts";
import type { DeliveryLoadingPlanView, StaffRole } from "@lfd/backoffice-contracts";

import { bootstrapE2e, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import {
  ADMIN_VERIFIER_OVERRIDE,
  addVehicle,
  admin,
  assign,
  forgetCustomer,
  openRound,
  seedDelivery,
  VEHICLES,
} from "./delivery-rounds-scene.js";
import { BINS, declareTypedBins, LOADING, loadingOf, shareBin } from "./delivery-loading-scene.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const DAY = serviceDay();

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  forgetCustomer();
});

function planOf(roundId: string) {
  return admin(ctx).get(`${LOADING}/loading/${roundId}/plan`);
}

/** Un véhicule de 1 000 L utiles, dont 100 L réfrigérés — par la route de la flotte. */
async function measuredVehicle(): Promise<string> {
  const response = await admin(ctx)
    .post(VEHICLES)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "Trafic mesuré",
      plate: "PL-123-AN",
      cargo: { lengthCm: 100, widthCm: 100, heightCm: 100 },
      refrigeration: { volumeLiters: 100, minTempC: 2, maxTempC: 6 },
    })
    .expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

describe("le plan de chargement d'une tournée composée", () => {
  it("charge à l'envers, pose le bac partagé en haut du premier arrêt, ignore les bacs annulés", async () => {
    const roundId = await openRound(ctx, DAY, await measuredVehicle());
    const orders = [
      await seedDelivery(ctx, DAY),
      await seedDelivery(ctx, DAY),
      await seedDelivery(ctx, DAY),
    ] as const;
    for (const order of orders) {
      await assign(ctx, DAY, roundId, order.id);
    }
    await declareTypedBins(ctx, { orderId: orders[0].id, whole: 1, half: false, innerBags: 0 });
    const [left] = await declareTypedBins(ctx, {
      orderId: orders[0].id,
      whole: 0,
      half: true,
      innerBags: 0,
    });
    await shareBin(ctx, orders[1].id, left ?? "");
    const [voided] = await declareTypedBins(ctx, {
      orderId: orders[1].id,
      whole: 1,
      half: false,
      innerBags: 0,
    });
    await admin(ctx).post(`${BINS}/${voided}/cancellation`).expect(204);
    await declareTypedBins(ctx, { orderId: orders[2].id, whole: 2, half: false, innerBags: 0 });
    const positions = (await loadingOf(ctx, roundId)).stops.map((stop) => stop.position);

    const plan = jsonBody<DeliveryLoadingPlanView>(await planOf(roundId).expect(200));

    expect(plan.vehicleName).toBe("Trafic mesuré");
    expect(
      plan.order.map((step) => [step.step, step.reference, step.bins.map((bin) => bin.half)]),
    ).toEqual([
      [1, orders[2].reference, [null, null]],
      [2, orders[1].reference, []],
      [3, orders[0].reference, [null, "left", "right"]],
    ]);
    const shared = plan.order[2]?.bins.slice(1) ?? [];
    expect(shared.map((bin) => [bin.reference, bin.sharedWithReference])).toEqual([
      [orders[0].reference, orders[1].reference],
      [orders[1].reference, orders[0].reference],
    ]);
    expect(plan.stacks).toEqual([
      {
        stackIndex: 1,
        binTypeName: "Bac M e2e",
        binTypeHeightCm: 22,
        height: 4,
        maxStack: 5,
        stopPositions: [positions[2], positions[0]],
        // G5 : au fond, contre le flanc gauche, dans la longueur.
        placement: {
          kind: "floor",
          row: 1,
          xCm: 0,
          yCm: 0,
          depthCm: 60,
          widthCm: 40,
          orientation: "length",
        },
      },
    ]);
    expect(plan.floor).toEqual({ lengthCm: 100, widthCm: 100, wheelArches: null });
    // Quatre bacs physiques de 60 × 40 × 22 cm = 211,2 L, arrondis au-dessus.
    expect(plan.volume).toEqual({
      dryLiters: 212,
      coldLiters: 0,
      dryCapacityLiters: 900,
      coldCapacityLiters: 100,
      dryOver: false,
      coldOver: false,
    });
    expect(plan.warnings).toEqual([]);
  });

  it("une tournée sans bac : un plan vide, lisible, qui ne promet pas que ça tient", async () => {
    const roundId = await openRound(ctx, DAY, await addVehicle(ctx, "Kangoo"));
    await assign(ctx, DAY, roundId, (await seedDelivery(ctx, DAY)).id);

    const plan = jsonBody<DeliveryLoadingPlanView>(await planOf(roundId).expect(200));

    expect(plan.order.map((step) => step.bins)).toEqual([[]]);
    expect(plan.stacks).toEqual([]);
    // Sans dimensions, pas de plancher à dessiner (G5).
    expect(plan.floor).toBeNull();
    expect(plan.volume).toMatchObject({ dryLiters: 0, dryCapacityLiters: null, dryOver: false });
    expect(plan.warnings.map((warning) => warning.kind)).toEqual(["unknown_cargo"]);
  });

  it("G5 : une pile qui ne tient pas au sol sort en `floor_over`, même quand les litres suffisent", async () => {
    const vehicle = await admin(ctx)
      .post(VEHICLES)
      .set(INTENT_KEY, freshIntent())
      .send({
        name: "Utilitaire étroit",
        plate: "PL-456-AN",
        cargo: { lengthCm: 100, widthCm: 50, heightCm: 100 },
        wheelArches: { lengthCm: 20, protrusionCm: 5, fromBackCm: 70, heightCm: 20 },
      })
      .expect(201);
    const roundId = await openRound(ctx, DAY, jsonBody<CreatedIdResponse>(vehicle).id);
    const order = await seedDelivery(ctx, DAY);
    await assign(ctx, DAY, roundId, order.id);
    // Six bacs M, cinq par pile : deux piles, une seule rangée de 61 cm tient.
    await declareTypedBins(ctx, { orderId: order.id, whole: 6, half: false, innerBags: 0 });
    const [position] = (await loadingOf(ctx, roundId)).stops.map((stop) => stop.position);

    const plan = jsonBody<DeliveryLoadingPlanView>(await planOf(roundId).expect(200));

    expect(plan.floor).toEqual({
      lengthCm: 100,
      widthCm: 50,
      wheelArches: { fromBackCm: 70, lengthCm: 20, protrusionCm: 5 },
    });
    expect(plan.stacks.map((stack) => stack.placement?.kind)).toEqual(["floor", "off_floor"]);
    expect(plan.volume.dryOver).toBe(false);
    expect(plan.warnings).toEqual([
      {
        kind: "floor_over",
        message: `1 pile ne tient pas au sol de « Utilitaire étroit » (arrêt ${String(position)}) : retirez un arrêt de la tournée ou changez de véhicule.`,
      },
    ]);
  });

  /**
   * 2026-10-07 : un type de bac se mesure au millimètre, un véhicule au
   * centimètre. Une manne de 665 mm (+ 1 cm de jeu = 675 mm) tient dans 68 cm,
   * pas dans 67 — un écart d'unité, ou un arrondi au centimètre, se verrait ici.
   */
  it.each([
    [68, "floor"],
    [67, "off_floor"],
  ])(
    "une manne de 66,5 cm dans un plancher de %i cm : %s, au millimètre près",
    async (lengthCm, kind) => {
      const vehicle = await admin(ctx)
        .post(VEHICLES)
        .set(INTENT_KEY, freshIntent())
        .send({
          name: "Plancher juste",
          plate: "PL-789-AN",
          cargo: { lengthCm, widthCm: 48, heightCm: 100 },
        })
        .expect(201);
      const manne = await admin(ctx)
        .post(`${LOADING}/bins`)
        .send({
          name: "Manne à pain",
          outer: { lengthMm: 665, widthMm: 460, heightMm: 715 },
          inner: { lengthMm: 645, widthMm: 440, heightMm: 695 },
          isotherm: false,
          maxStack: 1,
          divisible: false,
        })
        .expect(201);
      const roundId = await openRound(ctx, DAY, jsonBody<CreatedIdResponse>(vehicle).id);
      const order = await seedDelivery(ctx, DAY);
      await assign(ctx, DAY, roundId, order.id);
      await declareTypedBins(ctx, {
        orderId: order.id,
        binTypeId: jsonBody<CreatedIdResponse>(manne).id,
        whole: 1,
        half: false,
        innerBags: 0,
      });

      const plan = jsonBody<DeliveryLoadingPlanView>(await planOf(roundId).expect(200));

      expect(plan.stacks[0]?.binTypeHeightCm).toBe(71.5);
      expect(plan.stacks[0]?.placement).toEqual(
        kind === "floor"
          ? {
              kind: "floor",
              row: 1,
              xCm: 0,
              yCm: 0,
              depthCm: 66.5,
              widthCm: 46,
              orientation: "length",
            }
          : { kind: "off_floor" },
      );
      // 665 × 460 × 715 mm = 218 718 500 mm³ → 219 L, arrondis au-dessus.
      expect(plan.volume.dryLiters).toBe(219);
    },
  );

  /**
   * Régression (2026-10-06) : la hauteur utile de la caisse n'était jamais
   * comparée à celle d'une pile. Deux mannes de 715 mm, pile max 2, font
   * 1430 mm : le plan les empilait dans une caisse de 140 cm.
   */
  it.each([
    [140, [1, 1], ["floor", "off_floor"]],
    [145, [2], ["floor"]],
  ])(
    "deux mannes (pile max 2) dans une caisse de %i cm : piles %j",
    async (heightCm, heights, kinds) => {
      const vehicle = await admin(ctx)
        .post(VEHICLES)
        .set(INTENT_KEY, freshIntent())
        .send({
          name: "Caisse basse",
          plate: "PL-321-AN",
          cargo: { lengthCm: 70, widthCm: 50, heightCm },
        })
        .expect(201);
      const manne = await admin(ctx)
        .post(`${LOADING}/bins`)
        .send({
          name: "Manne à pain",
          outer: { lengthMm: 665, widthMm: 460, heightMm: 715 },
          inner: { lengthMm: 645, widthMm: 440, heightMm: 695 },
          isotherm: false,
          maxStack: 2,
          divisible: false,
        })
        .expect(201);
      const roundId = await openRound(ctx, DAY, jsonBody<CreatedIdResponse>(vehicle).id);
      const order = await seedDelivery(ctx, DAY);
      await assign(ctx, DAY, roundId, order.id);
      await declareTypedBins(ctx, {
        orderId: order.id,
        binTypeId: jsonBody<CreatedIdResponse>(manne).id,
        whole: 2,
        half: false,
        innerBags: 0,
      });

      const plan = jsonBody<DeliveryLoadingPlanView>(await planOf(roundId).expect(200));

      expect(plan.stacks.map((stack) => stack.height)).toEqual(heights);
      expect(plan.stacks.map((stack) => stack.placement?.kind)).toEqual(kinds);
      expect(plan.warnings.some((warning) => warning.kind === "floor_over")).toBe(
        kinds.includes("off_floor"),
      );
    },
  );

  it("une tournée inconnue répond 404", async () => {
    await planOf("round_inconnue").expect(404);
  });
});

describe("le droit `delivery_loading` (Q21)", () => {
  async function asRole(role: StaffRole): Promise<ReturnType<E2eContext["asSub"]>> {
    const sub = `staff-${role}`;
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: role,
        email: `${role}@lfc.test`,
        role,
        status: "active",
        auth0Id: sub,
      },
    });
    return ctx.asSub(sub);
  }

  it("le support ne lit pas le plan (403) ; le comptoir le lit", async () => {
    const roundId = await openRound(ctx, DAY, await addVehicle(ctx, "Kangoo"));

    await (await asRole("support")).get(`${LOADING}/loading/${roundId}/plan`).expect(403);
    await (await asRole("comptoir")).get(`${LOADING}/loading/${roundId}/plan`).expect(200);
  });
});
