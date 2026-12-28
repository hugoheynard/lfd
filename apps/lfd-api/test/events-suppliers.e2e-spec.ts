/**
 * E2E **les fournisseurs des événements**.
 *
 * Ce que seuls le vrai SQL et le vrai câblage prouvent : le compte maison se
 * juge sur le vrai payeur, les deux index uniques ferment la course de deux
 * gestes simultanés et se traduisent en 409, les `CHECK` de forme, et le mur
 * `events:write`.
 *
 * Doublée : la signature du jeton staff.
 */
import type { CreateEventSupplierPayload, EventSupplierView } from "@lfd/backoffice-contracts";

import {
  EventSupplierNameTakenError,
  EventWorkshopTakenError,
} from "../src/events/supplier/domain/errors/event-supplier-errors.js";
import { EventSupplierListRepository } from "../src/events/supplier/domain/ports/event-supplier-list.repository.js";
import { CompanyStatus } from "../src/platform/database/client/client.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  type E2eContext,
} from "./e2e-harness.js";
import { createSupplier, seedCustomer, seedHouse } from "./events-scene.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const ROUTE = "/admin/event-suppliers";
const WORKSHOP = { name: "LFC", kind: "workshop", account: null } as const;
const KITCHEN = { name: "Cuisine centrale", kind: "external", account: null } as const;
const READER_ROLE = {
  key: "lecteur-fournisseurs-evenement",
  label: "Lecteur des événements",
  grants: [{ resource: "events", action: "read" }],
} as const;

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

function admin() {
  return ctx.asSub(E2E_STAFF_SUB);
}

function post(payload: CreateEventSupplierPayload, agent = admin()) {
  return agent.post(ROUTE).set(INTENT_KEY, freshIntent()).send(payload);
}

async function listed(): Promise<readonly EventSupplierView[]> {
  return jsonBody<EventSupplierView[]>(await admin().get(ROUTE).expect(200));
}

function codeOf(response: Parameters<typeof jsonBody>[0]): string {
  return jsonBody<{ code: string }>(response).code;
}

describe("la liste des fournisseurs", () => {
  it("crée, modifie, archive et rétablit ; se lit par nom, archivés compris", async () => {
    const house = await seedHouse(ctx);
    const workshop = await createSupplier(ctx, { ...WORKSHOP, account: house });
    const kitchen = await createSupplier(ctx, KITCHEN);
    await admin()
      .put(`${ROUTE}/${kitchen}`)
      .send({ name: " Traiteur ", account: null })
      .expect(204);
    await admin().delete(`${ROUTE}/${kitchen}`).expect(204);

    expect(await listed()).toEqual([
      {
        id: workshop,
        name: "LFC",
        kind: "workshop",
        account: { ...house, companyName: "Office du tourisme", buyerName: "Camille Durand" },
        archivedAt: null,
      },
      {
        id: kitchen,
        name: "Traiteur",
        kind: "external",
        account: null,
        archivedAt: expect.any(String) as string,
      },
    ]);
    await admin().put(`${ROUTE}/${kitchen}`).send({ name: "Autre", account: null }).expect(409);
    await admin().post(`${ROUTE}/${kitchen}/restore`).expect(204);
    const row = await ctx.prisma.eventSupplier.findUniqueOrThrow({ where: { id: kitchen } });
    expect(row).toMatchObject({ archivedAt: null, updatedBy: E2E_STAFF_ID });
  });

  it("🔴 un nom ne se reprend pas, archivé compris", async () => {
    const id = await createSupplier(ctx, KITCHEN);
    await admin().delete(`${ROUTE}/${id}`).expect(204);
    const refused = await post({ ...KITCHEN, name: " CUISINE centrale" }).expect(409);
    expect(codeOf(refused)).toBe("events.supplier.name_taken");
    expect(refused.text).toContain("rétablissez-le");
  });

  it("🔴 un seul atelier en vigueur, au rétablissement aussi", async () => {
    const first = await createSupplier(ctx, WORKSHOP);
    expect(codeOf(await post({ ...WORKSHOP, name: "Labo 2" }).expect(409))).toBe(
      "events.supplier.workshop_taken",
    );
    await admin().delete(`${ROUTE}/${first}`).expect(204);
    await createSupplier(ctx, { ...WORKSHOP, name: "Labo 2" });
    expect(codeOf(await admin().post(`${ROUTE}/${first}/restore`).expect(409))).toBe(
      "events.supplier.workshop_taken",
    );
  });

  it("🔴 deux créations simultanées : une passe, l'autre est un 409 nommé", async () => {
    const workshops = await Promise.all([post(WORKSHOP), post({ ...WORKSHOP, name: "Labo 2" })]);
    expect(workshops.map(({ status }) => status).sort()).toEqual([201, 409]);
    const refusedWorkshop = workshops.find(({ status }) => status === 409);
    expect(refusedWorkshop && codeOf(refusedWorkshop)).toBe("events.supplier.workshop_taken");

    const names = await Promise.all([post(KITCHEN), post(KITCHEN)]);
    expect(names.map(({ status }) => status).sort()).toEqual([201, 409]);
    const refusedName = names.find(({ status }) => status === 409);
    expect(refusedName && codeOf(refusedName)).toBe("events.supplier.name_taken");
  });

  it("🔴 deux listes chargées avant toute écriture : l'index refuse, en mots du métier", async () => {
    const lists = ctx.app.get(EventSupplierListRepository);
    const gesture = { by: E2E_STAFF_ID, at: new Date() };
    const [first, sameName, sameWorkshop] = [
      await lists.load(),
      await lists.load(),
      await lists.load(),
    ];
    first.add("s1", "workshop", { name: "LFC", account: null }, gesture);
    sameName.add("s2", "external", { name: "lfc", account: null }, gesture);
    sameWorkshop.add("s3", "workshop", { name: "Labo 2", account: null }, gesture);
    await lists.save(first);
    await expect(lists.save(sameName)).rejects.toThrow(EventSupplierNameTakenError);
    await expect(lists.save(sameWorkshop)).rejects.toThrow(EventWorkshopTakenError);
  });

  it("un lecteur des événements lit la liste et ne l'écrit pas (403)", async () => {
    const id = await createSupplier(ctx, KITCHEN);
    await admin().post("/admin/staff-roles").send(READER_ROLE).expect(201);
    const { agent } = await staffWithRole(ctx, "lecteur", READER_ROLE.key);
    await agent.get(ROUTE).expect(200);
    await post(WORKSHOP, agent).expect(403);
    await agent.put(`${ROUTE}/${id}`).send({ name: "Autre", account: null }).expect(403);
    await agent.delete(`${ROUTE}/${id}`).expect(403);
    await agent.post(`${ROUTE}/${id}/restore`).expect(403);
  });
});

describe("le compte de l'atelier", () => {
  async function refused(payload: CreateEventSupplierPayload, status: number, code: string) {
    const response = await post(payload);
    expect({ status: response.status, code: codeOf(response) }).toEqual({ status, code });
    expect(await ctx.prisma.eventSupplier.count()).toBe(0);
  }

  it("refuse un compte non maison, inconnu, en attente, ou l'acheteur d'un autre", async () => {
    const customer = await seedCustomer(ctx);
    await refused({ ...WORKSHOP, account: customer }, 409, "events.supplier.account_not_in_house");

    const house = await seedHouse(ctx);
    const unknown = { ...house, companyId: "inconnu" };
    await refused({ ...WORKSHOP, account: unknown }, 404, "events.supplier.account_not_found");
    const stranger = await createUser(ctx.prisma, { auth0Sub: "auth0|etranger" });
    const foreign = { ...house, buyerUserId: stranger.id };
    await refused({ ...WORKSHOP, account: foreign }, 409, "events.supplier.buyer_unknown");
    await refused({ ...KITCHEN, account: house }, 409, "events.supplier.account_not_allowed");
    await ctx.prisma.company.update({
      where: { id: house.companyId },
      data: { status: CompanyStatus.pending },
    });
    await refused({ ...WORKSHOP, account: house }, 409, "events.supplier.account_pending");
  });

  it("🔴 la base refuse un compte incomplet, ou hors de l'atelier, écrit en direct", async () => {
    const house = await seedHouse(ctx);
    const workshop = await createSupplier(ctx, { ...WORKSHOP, account: house });
    const kitchen = await createSupplier(ctx, KITCHEN);
    const update = (
      id: string,
      data: Parameters<typeof ctx.prisma.eventSupplier.update>[0]["data"],
    ) => ctx.prisma.eventSupplier.update({ where: { id }, data });
    await expect(update(workshop, { buyerName: null })).rejects.toThrow(/supplier_account_shape/u);
    await expect(
      update(kitchen, { companyId: "c", companyName: "c", buyerUserId: "u", buyerName: "u" }),
    ).rejects.toThrow(/supplier_account_shape/u);
    await expect(update(kitchen, { kind: "autre" })).rejects.toThrow(/supplier_kind_known/u);
    await expect(update(kitchen, { name: " " })).rejects.toThrow(/supplier_name_present/u);
  });
});
