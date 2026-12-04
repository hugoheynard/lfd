/**
 * E2E — **la passation juge les fenêtres de la zone** (plan
 * `documentation/livraisons/plan-fenetres-par-zone.md`, lot Z2, D2, D3, D6).
 *
 * Ce que seul le vrai chemin prouve : la zone est celle que le code postal
 * livré désigne (la règle des frais), sa grille remplace les fenêtres inscrites
 * sur l'adresse sans les effacer, le particulier y est jugé et reste libre
 * hors d'elle, et l'échéance d'un panier récurrent est honorée.
 */
import { randomUUID } from "node:crypto";

import type {
  BillingAddressPayload,
  CreatedDeliveryZoneResponse,
  DeliveryAddressPayload,
} from "@lfd/contracts";

import {
  OccurrencePlacement,
  type OccurrencePlacementRequest,
} from "../src/recurring/channels/commerce/index.js";
import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { publishSalesTerms } from "./recurring-scene.js";

const OWNER = "auth0|zone-windows-owner";
const PERSO = "auth0|zone-windows-perso";
const DEADLINE_NOT_REGISTERED = "orders.fulfillment.deadline_not_registered";

const POSTAL: BillingAddressPayload = {
  label: "Hôtel",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/** Tous les jours, 06:00 → 08:00 au pas d'une heure : échéances 06:00, 07:00, 08:00. */
const GRID = {
  weekday: null,
  startTime: "06:00",
  endTime: "08:00",
  slotMinutes: 60,
  badge: null,
} as const;

let ctx: E2eContext;
let companyId = "";
let ownerId = "";
let zoneId = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, cardProvidersOverride("pi_zone_windows")],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  ownerId = (await createUser(ctx.prisma, { auth0Sub: OWNER })).id;
  await createUser(ctx.prisma, { auth0Sub: PERSO });
  companyId = (await createCompany(ctx.prisma, { status: CompanyStatus.active })).id;
  await attachTo(ctx.prisma, ownerId, companyId, CustomerRole.owner);
  const zone = await staff()
    .post("/admin/delivery-zones")
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Val d'Isère",
      postalPrefixes: ["73150"],
      fee: { mode: "amount", cents: 2_000 },
    })
    .expect(201);
  zoneId = jsonBody<CreatedDeliveryZoneResponse>(zone).id;
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

async function setSource(source: "commercial" | "generated"): Promise<void> {
  await staff()
    .put(`/admin/delivery-zones/${zoneId}/windows`)
    .send({ source, rules: [GRID] })
    .expect(204);
}

/** L'adresse du pro, en échéance, avec « avant 11:00 » inscrit par le commercial. */
async function proAddress(): Promise<string> {
  const payload: DeliveryAddressPayload = {
    ...POSTAL,
    isDefault: true,
    specs: {
      signatureRequired: null,
      note: "",
      slotList: { mode: "everyday", slots: [] },
      deliveryContact: null,
      gps: null,
      windowMode: "deadline",
      deadlines: { mode: "everyday", times: ["11:00"] },
    },
  };
  const created = await ctx
    .asSub(OWNER)
    .post(`/companies/${companyId}/delivery-addresses`)
    .set(INTENT_KEY, freshIntent())
    .send(payload)
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

function orderBefore(end: string, addressId: string | null): Record<string, unknown> {
  return {
    idempotencyKey: randomUUID(),
    salesTerms: null,
    requestedDeliveryDate: serviceDay(),
    fulfillmentMethod: "delivery",
    deliveryAddress: POSTAL,
    deliveryAddressId: addressId,
    note: "",
    lines: [{ sku: "VIE-001-1", quantity: 2 }],
    requestedWindow: { start: null, end },
  };
}

describe("un pro dans une zone générée", () => {
  it("demande une échéance de la grille, et plus celle inscrite sur son adresse", async () => {
    const addressId = await proAddress();
    await setSource("generated");

    const refused = await ctx
      .asSub(OWNER)
      .post("/orders")
      .send(orderBefore("11:00", addressId))
      .expect(409);
    expect(JSON.stringify(refused.body)).toContain(DEADLINE_NOT_REGISTERED);
    expect(JSON.stringify(refused.body)).toContain("06:00, 07:00, 08:00");
    expect(await ctx.prisma.order.count()).toBe(0);

    await ctx.asSub(OWNER).post("/orders").send(orderBefore("07:00", addressId)).expect(201);
  });

  it("retrouve la fenêtre de son adresse quand la zone repasse au commercial (D3)", async () => {
    const addressId = await proAddress();
    await setSource("generated");
    await setSource("commercial");

    await ctx.asSub(OWNER).post("/orders").send(orderBefore("11:00", addressId)).expect(201);
    await ctx.asSub(OWNER).post("/orders").send(orderBefore("07:00", addressId)).expect(409);
  });
});

describe("un particulier", () => {
  it("est jugé contre la grille d'une zone générée, en échéance comme le global (Q1)", async () => {
    await setSource("generated");

    const refused = await ctx
      .asSub(PERSO)
      .post("/orders")
      .send(orderBefore("09:30", null))
      .expect(409);
    expect(JSON.stringify(refused.body)).toContain(DEADLINE_NOT_REGISTERED);
    expect(await ctx.prisma.order.count()).toBe(0);

    await ctx.asSub(PERSO).post("/orders").send(orderBefore("08:00", null)).expect(201);
  });

  it("reste libre de l'heure dans une zone commerciale", async () => {
    await ctx.asSub(PERSO).post("/orders").send(orderBefore("09:30", null)).expect(201);
  });
});

describe("l'échéance d'un panier récurrent (D6)", () => {
  it("est honorée hors de la grille d'une zone générée", async () => {
    await publishSalesTerms(ctx);
    await ctx.prisma.company.update({
      where: { id: companyId },
      data: { grantedTerms: ["monthly"] },
    });
    await setSource("generated");
    const request: OccurrencePlacementRequest = {
      basketId: "basket_zone_windows",
      serviceDay: serviceDay(),
      buyerUserId: ownerId,
      companyId,
      routing: {
        method: "delivery",
        deliveryAddress: POSTAL,
        pickupAddressId: null,
        window: { start: null, end: "11:00" },
      },
      lines: [{ sku: "VIE-001-1", quantity: 6 }],
      note: "",
      deltas: { added: [], removed: [] },
      salesTerms: { key: "salesTermsPro", revision: 1, fileId: null },
    };

    const outcome = await ctx.app.get(OccurrencePlacement).place(request);

    expect(outcome.kind).toBe("placed");
  });
});
