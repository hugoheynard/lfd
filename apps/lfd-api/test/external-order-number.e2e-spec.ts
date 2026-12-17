import { randomUUID } from "node:crypto";

import {
  type AdminOrdersPage,
  EXTERNAL_ORDER_NUMBER_ERRORS,
  type ExternalOrderNumberScopeView,
  type MyExternalOrderNumberView,
} from "@lfd/contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { CROISSANT, approve, remittedAccountOrder, team } from "./delivered-correction-scene.js";
import { proposeSupplement } from "./delivered-supplement-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { pickupSite } from "./order-factory.js";
import { cardProvidersOverride } from "./card-payments.js";

/**
 * E2E — **la référence de commande donnée par le client** (plan
 * `documentation/commandes/passation/reference-de-commande-du-client.md`,
 * lots § 1, § 2 et § 4).
 *
 * Ce que seul le vrai serveur prouve : le réglage écrit puis lu en base par la
 * passation, l'héritage des sites vivant et la dérogation qui l'emporte, le
 * refus qui n'écrit rien, la colonne et son CHECK, la correction de l'équipe
 * et du client sous le mur, la recherche de la liste, et la référence reprise
 * par un complément.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */

const BUYER_A = "auth0|chalet-a";
const BUYER_B = "auth0|chalet-b";
const STRANGER = "auth0|autre-maison";
const SERVICE_DAY = serviceDay();

let ctx: E2eContext;
let principalId = "";
let siteA = "";
let siteB = "";
let pickupId = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, cardProvidersOverride("pi_external_number")],
  });
});

afterAll(async () => {
  await ctx.close();
});

/** Une société active, au compte, et son détenteur. */
async function accountCompany(
  name: string,
  buyerSub: string,
  parentCompanyId: string | null,
): Promise<string> {
  const company = await createCompany(ctx.prisma, {
    status: CompanyStatus.active,
    raisonSociale: name,
  });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly], parentCompanyId },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: buyerSub });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return company.id;
}

beforeEach(async () => {
  await ctx.reset();
  principalId = await accountCompany("Groupe des Chalets", "auth0|groupe", null);
  siteA = await accountCompany("Chalet A", BUYER_A, principalId);
  siteB = await accountCompany("Chalet B", BUYER_B, principalId);
  await accountCompany("Autre maison", STRANGER, null);
  pickupId = await pickupSite(ctx.prisma);
});

function basket(externalOrderNumber?: string): Record<string, unknown> {
  return {
    idempotencyKey: randomUUID(),
    salesTerms: null,
    settlement: "account",
    fulfillmentMethod: "pickup",
    requestedWindow: { start: "07:00", end: "08:00" },
    pickupAddressId: pickupId,
    requestedDeliveryDate: SERVICE_DAY,
    note: "",
    lines: [{ sku: "VIE-001-1", quantity: 6 }],
    ...(externalOrderNumber === undefined ? {} : { externalOrderNumber }),
  };
}

/** Le principal coché, ses sites aussi, sauf le Chalet B : un site sur deux. */
async function oneSiteOutOfTwo(): Promise<void> {
  await ctx
    .asSub(E2E_STAFF_SUB)
    .put(`/admin/companies/${principalId}/external-order-number`)
    .send({
      own: true,
      sitesInherit: true,
      siteOverrides: [{ siteId: siteB, enabled: false }],
    })
    .expect(204);
}

async function placedBy(sub: string, externalOrderNumber?: string): Promise<string> {
  const response = await ctx
    .asSub(sub)
    .post("/orders")
    .send(basket(externalOrderNumber))
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function numberOf(orderId: string): Promise<string | null> {
  const row = await ctx.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return row.externalOrderNumber;
}

describe("le réglage, sur la fiche du principal (§ 1)", () => {
  it("l'écran lit la valeur propre, l'héritage et la dérogation de chaque site", async () => {
    await oneSiteOutOfTwo();

    const view = jsonBody<ExternalOrderNumberScopeView>(
      await ctx
        .asSub(E2E_STAFF_SUB)
        .get(`/admin/companies/${principalId}/external-order-number`)
        .expect(200),
    );

    expect(view).toMatchObject({
      companyId: principalId,
      own: true,
      effective: true,
      sitesInherit: true,
      parentCompanyId: null,
    });
    expect(view.sites).toEqual([
      { siteId: siteA, name: "Chalet A", inherits: true, override: null, effective: true },
      { siteId: siteB, name: "Chalet B", inherits: false, override: false, effective: false },
    ]);
  });

  it("le geste est journalisé sur le principal ; rejoué, il n'écrit rien de plus", async () => {
    await oneSiteOutOfTwo();
    await oneSiteOutOfTwo();

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: principalId, type: "company.external_order_number_set" },
    });
    expect(facts).toHaveLength(1);
  });

  it("le site d'une autre maison : 409 nommé, rien n'est écrit", async () => {
    const other = await accountCompany("Ailleurs", "auth0|ailleurs", null);

    const response = await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/companies/${principalId}/external-order-number`)
      .send({ own: true, sitesInherit: true, siteOverrides: [{ siteId: other, enabled: true }] });

    expect(response.status).toBe(409);
    expect(jsonBody<{ code: string }>(response).code).toBe(
      EXTERNAL_ORDER_NUMBER_ERRORS.foreignSite,
    );
    expect(await ctx.prisma.companyExternalOrderNumber.count()).toBe(0);
  });
});

describe("le champ de la boutique (§ 4, GET /me/external-order-number)", () => {
  it("le site qui hérite voit le champ, le site en dérogation et l'autre maison non", async () => {
    await oneSiteOutOfTwo();

    const accepted = async (sub: string): Promise<boolean> =>
      jsonBody<MyExternalOrderNumberView>(
        await ctx.asSub(sub).get("/me/external-order-number").expect(200),
      ).accepted;

    expect(await accepted(BUYER_A)).toBe(true);
    expect(await accepted(BUYER_B)).toBe(false);
    expect(await accepted(STRANGER)).toBe(false);
  });
});

describe("un site revient à l'héritage par sa propre fiche (§ 4)", () => {
  it("la dérogation du site est retirée chez lui ; le principal n'a ni ligne ni fait de plus", async () => {
    await oneSiteOutOfTwo();
    const principalRow = await ctx.prisma.companyExternalOrderNumber.findUniqueOrThrow({
      where: { companyId: principalId },
    });

    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/companies/${siteB}/external-order-number`)
      .send({ own: null, sitesInherit: false, siteOverrides: [] })
      .expect(204);

    const site = jsonBody<ExternalOrderNumberScopeView>(
      await ctx
        .asSub(E2E_STAFF_SUB)
        .get(`/admin/companies/${siteB}/external-order-number`)
        .expect(200),
    );
    expect(site).toMatchObject({ own: null, effective: true });
    expect(
      await ctx.prisma.companyExternalOrderNumber.findUniqueOrThrow({
        where: { companyId: principalId },
      }),
    ).toEqual(principalRow);
    const principalFacts = await ctx.prisma.activityEvent.count({
      where: { subjectId: principalId, type: "company.external_order_number_set" },
    });
    expect(principalFacts).toBe(1);
    const siteFacts = await ctx.prisma.activityEvent.count({
      where: { subjectId: siteB, type: "company.external_order_number_set" },
    });
    expect(siteFacts).toBe(1);
    expect(await placedBy(BUYER_B, "PO-2026-0778")).toEqual(expect.any(String));
  });

  it("« comme le principal » sur un principal : 400 nommé, rien n'est écrit", async () => {
    const response = await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/companies/${principalId}/external-order-number`)
      .send({ own: null, sitesInherit: true, siteOverrides: [] });

    expect(response.status).toBe(400);
    expect(jsonBody<{ code: string }>(response).code).toBe(
      EXTERNAL_ORDER_NUMBER_ERRORS.ownRequired,
    );
    expect(await ctx.prisma.companyExternalOrderNumber.count()).toBe(0);
  });
});

/** Un staff qui a la saisie (`b2b_place_order:write`), sans la fiche client. */
async function placingOnlyStaff(): Promise<string> {
  const key = "saisie-seule";
  await ctx.prisma.staffRoleDefinition.create({
    data: {
      key,
      label: key,
      grants: [
        { resource: "b2b_counter", action: "read" },
        { resource: "b2b_place_order", action: "write" },
      ],
    },
  });
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Léa",
      lastName: key,
      email: `${key}@lfc.test`,
      roleKey: key,
      role: null,
      status: "active",
      auth0Id: `sub-${key}`,
    },
  });
  return `sub-${key}`;
}

describe("le champ de la saisie de l'équipe (§ 4, GET /admin/orders/external-order-number-policy)", () => {
  it("le comptoir, sans la fiche client, lit si le champ paraît, avec la règle de la passation", async () => {
    await oneSiteOutOfTwo();
    const counter = await placingOnlyStaff();
    const accepted = async (companyId: string): Promise<boolean> =>
      jsonBody<MyExternalOrderNumberView>(
        await ctx
          .asSub(counter)
          .get(`/admin/orders/external-order-number-policy/${companyId}`)
          .expect(200),
      ).accepted;

    expect(await accepted(siteA)).toBe(true);
    expect(await accepted(siteB)).toBe(false);
    await ctx
      .asSub(counter)
      .get("/admin/orders/external-order-number-policy/societe-inconnue")
      .expect(404);
    // Il n'a pas la fiche : le réglage lui-même lui reste fermé.
    await ctx
      .asSub(counter)
      .get(`/admin/companies/${principalId}/external-order-number`)
      .expect(403);
  });
});

describe("la passation boutique d'un site (§ 2, § 2)", () => {
  it("le site qui hérite accepte la référence : écrite, relue par l'équipe et par le client", async () => {
    await oneSiteOutOfTwo();

    const id = await placedBy(BUYER_A, " PO-2026-0778 ");

    expect(await numberOf(id)).toBe("PO-2026-0778");
    const staff = await ctx.asSub(E2E_STAFF_SUB).get(`/admin/orders/${id}`).expect(200);
    expect(staff.body).toMatchObject({ externalOrderNumber: "PO-2026-0778" });
    const mine = await ctx.asSub(BUYER_A).get(`/orders/${id}`).expect(200);
    expect(mine.body).toMatchObject({ externalOrderNumber: "PO-2026-0778" });
  });

  it("le site en dérogation la refuse : 409 nommé, aucune commande écrite", async () => {
    await oneSiteOutOfTwo();

    const response = await ctx.asSub(BUYER_B).post("/orders").send(basket("PO-2026-0778"));

    expect(response.status).toBe(409);
    expect(jsonBody<{ code: string }>(response).code).toBe(
      EXTERNAL_ORDER_NUMBER_ERRORS.notAccepted,
    );
    expect(await ctx.prisma.order.count()).toBe(0);
  });

  it("le site en dérogation passe sans référence, comme avant", async () => {
    await oneSiteOutOfTwo();

    const id = await placedBy(BUYER_B);

    expect(await numberOf(id)).toBeNull();
  });

  it("une référence de 51 caractères : 400, aucune commande écrite", async () => {
    await oneSiteOutOfTwo();

    const response = await ctx
      .asSub(BUYER_A)
      .post("/orders")
      .send(basket("P".repeat(51)));

    expect(response.status).toBe(400);
    expect(jsonBody<{ code: string }>(response).code).toBe(EXTERNAL_ORDER_NUMBER_ERRORS.invalid);
    expect(await ctx.prisma.order.count()).toBe(0);
  });

  it("la liste des commandes de l'équipe la trouve par la référence du client", async () => {
    await oneSiteOutOfTwo();
    const id = await placedBy(BUYER_A, "PO-2026-0778");
    await placedBy(BUYER_B);

    const page = jsonBody<AdminOrdersPage>(
      await ctx.asSub(E2E_STAFF_SUB).get("/admin/orders?q=po-2026-0778").expect(200),
    );

    expect(page.rows.map((row) => [row.id, row.externalOrderNumber])).toEqual([
      [id, "PO-2026-0778"],
    ]);
  });
});

describe("la correction (§ 3, § 3)", () => {
  it("l'équipe corrige la référence : 204, écrite, le fait dans la boîte d'envoi", async () => {
    await oneSiteOutOfTwo();
    const id = await placedBy(BUYER_A, "PO-777");

    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/orders/${id}/external-order-number`)
      .send({ externalOrderNumber: "PO-778" })
      .expect(204);

    expect(await numberOf(id)).toBe("PO-778");
    const facts = await ctx.prisma.outboxMessage.findMany({
      where: { type: "order.external_number_corrected" },
    });
    expect(facts.map((fact) => fact.payload)).toEqual([
      expect.objectContaining({ orderId: id, before: "PO-777", after: "PO-778" }),
    ]);
  });

  it("le client de la société corrige depuis « Mes commandes », puis l'efface", async () => {
    await oneSiteOutOfTwo();
    const id = await placedBy(BUYER_A);

    await ctx
      .asSub(BUYER_A)
      .put(`/orders/${id}/external-order-number`)
      .send({ externalOrderNumber: "PO-778" })
      .expect(204);
    expect(await numberOf(id)).toBe("PO-778");

    await ctx
      .asSub(BUYER_A)
      .put(`/orders/${id}/external-order-number`)
      .send({ externalOrderNumber: null })
      .expect(204);
    expect(await numberOf(id)).toBeNull();
  });

  it("le site décoché ne pose pas de référence après coup, mais l'efface", async () => {
    await oneSiteOutOfTwo();
    const id = await placedBy(BUYER_A, "PO-777");
    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/companies/${principalId}/external-order-number`)
      .send({ own: true, sitesInherit: false, siteOverrides: [] })
      .expect(204);

    const refused = await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/orders/${id}/external-order-number`)
      .send({ externalOrderNumber: "PO-778" });
    expect(refused.status).toBe(409);
    expect(await numberOf(id)).toBe("PO-777");

    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/orders/${id}/external-order-number`)
      .send({ externalOrderNumber: "" })
      .expect(204);
    expect(await numberOf(id)).toBeNull();
  });

  /** Le mur tenant : une commande d'une autre société n'existe pas pour lui. */
  it("le client d'une autre maison : 404, rien ne change", async () => {
    await oneSiteOutOfTwo();
    const id = await placedBy(BUYER_A, "PO-777");

    await ctx
      .asSub(STRANGER)
      .put(`/orders/${id}/external-order-number`)
      .send({ externalOrderNumber: "PO-PIRATE" })
      .expect(404);

    expect(await numberOf(id)).toBe("PO-777");
  });

  it("le client d'un site frère : 404 aussi", async () => {
    await oneSiteOutOfTwo();
    const id = await placedBy(BUYER_A, "PO-777");

    await ctx
      .asSub(BUYER_B)
      .put(`/orders/${id}/external-order-number`)
      .send({ externalOrderNumber: null })
      .expect(404);

    expect(await numberOf(id)).toBe("PO-777");
  });
});

describe("le bon de livraison déjà remis (§ 4, § 4)", () => {
  it("une correction fige une version neuve du BL, qui porte la référence corrigée", async () => {
    const origin = await remittedAccountOrder(ctx, 5);
    const { companyId } = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: origin.id },
      select: { companyId: true },
    });
    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/companies/${companyId ?? ""}/external-order-number`)
      .send({ own: true, sitesInherit: false, siteOverrides: [] })
      .expect(204);
    const before = await ctx.prisma.deliveryNoteVersion.findMany({
      where: { note: { orderId: origin.id } },
    });
    expect(before.length).toBeGreaterThan(0);

    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/orders/${origin.id}/external-order-number`)
      .send({ externalOrderNumber: "PO-2026-0778" })
      .expect(204);
    await ctx.drain();

    const versions = await ctx.prisma.deliveryNoteVersion.findMany({
      where: { note: { orderId: origin.id } },
      orderBy: { contentVersion: "asc" },
    });
    expect(versions).toHaveLength(before.length + 1);
    const latest = versions.at(-1);
    expect(latest?.cause).toBe("external_number_corrected");
    expect(latest?.rendered).toMatchObject({ note: { externalOrderNumber: "PO-2026-0778" } });
    // L'exemplaire d'avant reste tel qu'il est sorti : sans référence.
    expect(versions[0]?.rendered).not.toMatchObject({
      note: { externalOrderNumber: "PO-2026-0778" },
    });
    const note = await ctx.prisma.deliveryNote.findFirstOrThrow({ where: { orderId: origin.id } });
    expect(note.contentVersion).toBe(latest?.contentVersion);
  });
});

describe("l'héritage par un complément (§ 2)", () => {
  it("le complément d'une commande reprend sa référence, sans rejuger le réglage", async () => {
    const { author, approver } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    const originCompany = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: origin.id },
      select: { companyId: true },
    });
    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/companies/${originCompany.companyId ?? ""}/external-order-number`)
      .send({ own: true, sitesInherit: false, siteOverrides: [] })
      .expect(204);
    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/orders/${origin.id}/external-order-number`)
      .send({ externalOrderNumber: "PO-2026-0778" })
      .expect(204);
    // Décoché ensuite : le complément n'est pas une passation, il hérite quand même.
    await ctx
      .asSub(E2E_STAFF_SUB)
      .put(`/admin/companies/${originCompany.companyId ?? ""}/external-order-number`)
      .send({ own: false, sitesInherit: false, siteOverrides: [] })
      .expect(204);

    const { proposalId } = await proposeSupplement(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
    ]);
    const approval = await approve(ctx, approver.agent, proposalId);
    const supplementId = approval.result["supplementOrderId"];

    expect(typeof supplementId).toBe("string");
    expect(await numberOf(typeof supplementId === "string" ? supplementId : "")).toBe(
      "PO-2026-0778",
    );
  });
});
