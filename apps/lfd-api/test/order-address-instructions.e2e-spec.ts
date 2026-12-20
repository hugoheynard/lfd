/**
 * E2E **les consignes de l'adresse figées à la passation**, sur la vraie base.
 *
 * Ce que seule cette suite prouve : la note de l'adresse du carnet et sa
 * procédure de livraison (dans l'ordre de ses étapes) arrivent jusqu'au JSON
 * `orders.fulfillment`, lues sous le mur de la société ; une adresse inconnue
 * ou d'une autre maison ne prête rien ; et une procédure corrigée après la commande ne change pas ce
 * que la commande a figé.
 */
import { randomUUID } from "node:crypto";

import {
  type BillingAddressPayload,
  type DeliveryAddressPayload,
  type OrderFulfillment,
  orderFulfillmentSchema,
} from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import {
  DeliveryDefaultsReader,
  NO_DELIVERY_DEFAULTS,
} from "../src/lafoliecoffee/orders/domain/ports/delivery-defaults.reader.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { cardProvidersOverride } from "./card-payments.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const OWNER = "auth0|owner";
const SERVICE_DAY = serviceDay();
const ADDRESS_NOTE = "Sonner au 2, porte du fond.";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

const POSTAL: BillingAddressPayload = {
  label: "Hôtel",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

let ctx: E2eContext;
let companyId: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      cardProvidersOverride("pi_order_address_instructions"),
      { token: AdminTokenVerifier, value: stubAdminVerifier },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  const owner = await createUser(ctx.prisma, { auth0Sub: OWNER });
  const company = await createCompany(ctx.prisma, { status: "active" });
  companyId = company.id;
  await attachTo(ctx.prisma, owner.id, companyId, CustomerRole.owner);
  await ctx.prisma.deliveryZone.create({
    data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 2000 },
  });
  await ctx
    .asSub(E2E_STAFF_SUB)
    .patch("/admin/delivery-availability")
    .send({ windowMode: "deadline" })
    .expect(204);
});

/** Une adresse du carnet, avec sa note et une échéance à « 06:00 ». */
async function bookAddress(note: string): Promise<string> {
  const payload: DeliveryAddressPayload = {
    ...POSTAL,
    isDefault: true,
    specs: {
      signatureRequired: null,
      note,
      slotList: { mode: "everyday", slots: [] },
      deliveryContact: null,
      gps: null,
      deadlines: { mode: "everyday", times: ["06:00"] },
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

/** Ajoute une étape à la procédure de l'adresse, par la route du client. */
async function addStep(addressId: string, title: string, body: string): Promise<void> {
  await ctx
    .asSub(OWNER)
    .post(`/companies/${companyId}/delivery-addresses/${addressId}/procedure/steps`)
    .set(INTENT_KEY, freshIntent())
    .field("title", title)
    .field("body", body)
    .expect(201);
}

async function placeAt(addressId: string | null): Promise<string> {
  const placed = await ctx
    .asSub(OWNER)
    .post("/orders")
    .send({
      idempotencyKey: randomUUID(),
      salesTerms: null,
      requestedDeliveryDate: SERVICE_DAY,
      fulfillmentMethod: "delivery",
      deliveryAddress: POSTAL,
      deliveryAddressId: addressId,
      note: "",
      lines: [{ sku: "VIE-001-1", quantity: 2 }],
      requestedWindow: { start: null, end: "06:00" },
    })
    .expect(201);
  return jsonBody<{ id: string }>(placed).id;
}

async function agreedOf(orderId: string): Promise<OrderFulfillment> {
  const row = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { fulfillment: true },
  });
  return orderFulfillmentSchema.parse(row.fulfillment);
}

describe("les consignes de l'adresse, figées à la passation", () => {
  it("la commande relue porte la note et les étapes, dans leur ordre", async () => {
    const addressId = await bookAddress(ADDRESS_NOTE);
    await addStep(addressId, "Portail", "Code 1234");
    await addStep(addressId, "Cuisine", "Déposer en chambre froide");

    const agreed = await agreedOf(await placeAt(addressId));

    expect(agreed.addressNote).toBe(ADDRESS_NOTE);
    expect(agreed.procedure).toEqual([
      { title: "Portail", body: "Code 1234" },
      { title: "Cuisine", body: "Déposer en chambre froide" },
    ]);
  });

  it("une adresse sans procédure fige sa note et aucune étape", async () => {
    const agreed = await agreedOf(await placeAt(await bookAddress(ADDRESS_NOTE)));

    expect(agreed.addressNote).toBe(ADDRESS_NOTE);
    expect(agreed.procedure).toEqual([]);
  });

  it("une procédure corrigée après la commande ne change pas ce qu'elle a figé", async () => {
    const addressId = await bookAddress("");
    await addStep(addressId, "Portail", "Code 1234");
    const orderId = await placeAt(addressId);

    await addStep(addressId, "Ajoutée après", "");

    expect((await agreedOf(orderId)).procedure).toEqual([{ title: "Portail", body: "Code 1234" }]);
  });
});

/**
 * Le lecteur, sous la passation : une commande pro sans adresse inscrite ne
 * passe pas (son échéance n'est inscrite nulle part), donc le mur et l'adresse
 * dictée s'éprouvent sur le lecteur lui-même, contre la vraie base.
 */
describe("les consignes lues sous le mur de la société", () => {
  it("l'adresse d'une autre maison ne prête ni sa note ni sa procédure", async () => {
    const addressId = await bookAddress(ADDRESS_NOTE);
    await addStep(addressId, "Portail", "Code 1234");
    const other = await createCompany(ctx.prisma, { status: "active" });

    const read = await ctx.app.get(DeliveryDefaultsReader).of(addressId, other.id, SERVICE_DAY);

    expect(read).toEqual(NO_DELIVERY_DEFAULTS);
  });

  it("une adresse inconnue — dictée à la volée — ne rend rien", async () => {
    const read = await ctx.app
      .get(DeliveryDefaultsReader)
      .of("01JUNKNOWNADDRESS000000000", companyId, SERVICE_DAY);

    expect(read.addressNote).toBe("");
    expect(read.procedure).toEqual([]);
  });

  it("des consignes illisibles taisent la note, mais la procédure reste lue", async () => {
    const addressId = await bookAddress(ADDRESS_NOTE);
    await addStep(addressId, "Portail", "Code 1234");
    await ctx.prisma.address.update({
      where: { id: addressId },
      data: { deliverySpecs: { forme: "inattendue" } },
    });

    const read = await ctx.app.get(DeliveryDefaultsReader).of(addressId, companyId, SERVICE_DAY);

    expect(read.addressNote).toBe("");
    expect(read.procedure).toEqual([{ title: "Portail", body: "Code 1234" }]);
  });
});
