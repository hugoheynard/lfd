/**
 * E2E des **suggestions décidées par le staff** (RS1 et RS3 de
 * `documentation/recommandation-produit/suggestions-du-staff.md`).
 *
 * Ce qu'aucun test unitaire ne prouve : la ligne écrite et relue (tableau de
 * SKU, jours en `DATE`, phrase en trois colonnes), les CHECK, le fait de
 * journal dans la transaction, l'ordre réglé appliqué par la lecture des
 * règles applicables, et le mur `lfc_suggestions`.
 *
 * RS6 : les résultats estimés — compteurs `staff` filtrés en base, ventes
 * agrégées par la commande (jour de passation à Paris, ni annulée, ni saisie
 * par le staff), plafond des ajouts et prix HT moyen.
 */
import type {
  StaffSuggestionCountersView,
  StaffSuggestionOrderView,
  StaffSuggestionRulePayload,
  StaffSuggestionRuleView,
} from "@lfd/contracts";
import type { StaffSuggestionResultsView } from "@lfd/backoffice-contracts";

import request from "supertest";

import { CommandBus } from "@nestjs/cqrs";

import { CancelOrderCommand } from "../src/lafoliecoffee/orders/cancellation/application/commands/cancel-order.command.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { E2E_FAMILIES } from "./catalog-fixture.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import {
  cardGatewayDouble,
  payByCard,
  pickupSite,
  placeOrder,
  placeOrderForCustomer,
} from "./order-factory.js";
import {
  bootstrapE2e,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { staffWith, stubAdminVerifier } from "./operations-at-commerce-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const SUGGESTIONS = "/admin/suggestions";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: cardGatewayDouble("pi_resultats") },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

/** « Croissant au panier → baguette », de aujourd'hui à dans une semaine — relatif à maintenant. */
function croissantRule(over: Partial<StaffSuggestionRulePayload> = {}): StaffSuggestionRulePayload {
  return {
    trigger: { kind: "product_in_cart", ref: "VIE-001-1" },
    suggestedSkus: ["PAI-001-1"],
    placement: "cart",
    audience: "both",
    startsOn: serviceDay(0),
    endsOn: serviceDay(7),
    phrase: { fr: "Avec un croissant, la baguette", it: "Con un cornetto" },
    priority: 0,
    ...over,
  };
}

const admin = () => ctx.asSub(E2E_STAFF_SUB);

async function create(body: StaffSuggestionRulePayload): Promise<string> {
  const response = await admin()
    .post(SUGGESTIONS)
    .set(INTENT_KEY, freshIntent())
    .send(body)
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function list(): Promise<readonly StaffSuggestionRuleView[]> {
  return jsonBody<StaffSuggestionRuleView[]>(await admin().get(SUGGESTIONS).expect(200));
}

async function applicable(query: string): Promise<readonly string[]> {
  const response = await admin().get(`${SUGGESTIONS}/applicable?${query}`).expect(200);
  return jsonBody<StaffSuggestionRuleView[]>(response).map((rule) => rule.id);
}

/** Des gestes `staff` sur une règle, envoyés comme la boutique les envoie (sans jeton). */
async function beacon(
  ruleId: string,
  sku: string,
  event: string,
  times: number,
  origin: { readonly source: "staff" | "data"; readonly placement: string } = {
    source: "staff",
    placement: ruleId.toLowerCase(),
  },
): Promise<void> {
  const events = Array.from({ length: times }, () => ({ sku, event, ...origin }));
  await request(ctx.app.getHttpServer()).post("/shop/audience").send({ events }).expect(204);
}

let orderSeq = 0;

/** Ce qui écarte une vente des résultats : l'annulation, ou la saisie par le staff. */
type SaleKind = "counted" | "cancelled" | "byStaff";

/**
 * Une commande passée maintenant d'une seule ligne, par le vrai chemin
 * (`placeOrder`, plan T). Le prix est celui du catalogue ; rend le total HT
 * de la ligne que la passation a figé, en centimes.
 */
async function seedSale(
  sku: string,
  quantity: number,
  kind: SaleKind = "counted",
): Promise<number> {
  orderSeq += 1;
  const author = await createUser(ctx.prisma, {
    auth0Sub: `auth0|resultats-${String(orderSeq)}`,
    email: `resultats-${String(orderSeq)}@example.test`,
  });
  const content = {
    buyerUserId: author.id,
    fulfillment: { method: "pickup" as const, pickupSiteId: await pickupSite(ctx.prisma) },
    lines: [{ sku, quantity }],
  };
  const order =
    kind === "byStaff"
      ? await placeOrderForCustomer(ctx, {
          ...content,
          companyId: await accountCompanyOf(author.id),
          staffUserId: E2E_STAFF_ID,
          settlement: "account",
        })
      : await placeOrder(ctx, content);
  await payByCard(ctx, order);
  if (kind === "cancelled") {
    await ctx.app
      .get(CommandBus)
      .execute(new CancelOrderCommand(order.id, E2E_STAFF_ID, "Le client renonce."));
    await ctx.drain();
  }
  const line = await ctx.prisma.orderLine.findFirstOrThrow({
    where: { orderId: order.id },
    select: { lineTotalCents: true },
  });
  return line.lineTotalCents;
}

/** Une société au compte dont `userId` est le détenteur — l'équipe ne saisit que pour une société. */
async function accountCompanyOf(userId: string): Promise<string> {
  const company = await createCompany(ctx.prisma);
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: ["monthly"] },
  });
  await attachTo(ctx.prisma, userId, company.id, CustomerRole.owner);
  return company.id;
}

describe("les suggestions décidées", () => {
  it("crée une règle, la relit telle quelle, et la journalise au nom de son auteur", async () => {
    const id = await create(croissantRule());

    expect(await list()).toEqual([
      expect.objectContaining({
        id,
        audienceKey: id.toLowerCase(),
        trigger: { kind: "product_in_cart", ref: "VIE-001-1" },
        suggestedSkus: ["PAI-001-1"],
        startsOn: serviceDay(0),
        endsOn: serviceDay(7),
        phrase: { fr: "Avec un croissant, la baguette", it: "Con un cornetto" },
        active: true,
        archivedAt: null,
      }),
    ]);
    const row = await ctx.prisma.staffSuggestionRule.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ createdBy: E2E_STAFF_ID, updatedBy: E2E_STAFF_ID });
    const facts = await ctx.prisma.activityEvent.findMany({ where: { subjectId: id } });
    expect(facts.map((fact) => fact.type)).toEqual(["staff_suggestion.created"]);
  });

  it("refuse en nommant le cas : article inconnu, famille inconnue, déclencheur suggéré, fin passée", async () => {
    const refused = async (body: StaffSuggestionRulePayload, code: string) => {
      const response = await admin()
        .post(SUGGESTIONS)
        .set(INTENT_KEY, freshIntent())
        .send(body)
        .expect(400);
      expect(response.body).toMatchObject({ code });
    };
    await refused(croissantRule({ suggestedSkus: ["ZZZ-404"] }), "suggestions.catalogue_unknown");
    await refused(
      croissantRule({ trigger: { kind: "category_in_cart", ref: "fam-404" } }),
      "suggestions.catalogue_unknown",
    );
    await refused(
      croissantRule({ suggestedSkus: ["VIE-001-1"] }),
      "suggestions.suggested_is_trigger",
    );
    await refused(
      croissantRule({ startsOn: serviceDay(-7), endsOn: serviceDay(-1) }),
      "suggestions.period_over",
    );
    await refused(
      croissantRule({ trigger: { kind: "product_viewed", ref: "VIE-001-1" } }),
      "suggestions.placement_mismatch",
    );
    expect(await list()).toEqual([]);
  });

  it("accepte une famille servie, la coupe puis l'archive — archivée, elle ne s'écrit plus", async () => {
    const id = await create(
      croissantRule({ trigger: { kind: "category_in_cart", ref: E2E_FAMILIES.VIE.id } }),
    );
    await admin().put(`${SUGGESTIONS}/${id}/active`).send({ active: false }).expect(200);
    await admin().put(`${SUGGESTIONS}/${id}/archive`).expect(200);

    const [archived] = await list();
    expect(archived).toMatchObject({ id, active: false });
    expect(archived?.archivedAt).not.toBeNull();
    const again = await admin().put(`${SUGGESTIONS}/${id}`).send(croissantRule()).expect(409);
    expect(again.body).toMatchObject({ code: "suggestions.archived" });
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: id },
      orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "staff_suggestion.created",
      "staff_suggestion.deactivated",
      "staff_suggestion.archived",
    ]);
  });

  it("applique la période, l'audience et l'ordre réglé — récente, puis priorité", async () => {
    const older = await create(croissantRule({ priority: 9 }));
    const newer = await create(croissantRule({ priority: 1 }));
    await create(croissantRule({ audience: "public" }));
    await create(croissantRule({ startsOn: serviceDay(1), endsOn: serviceDay(7) }));

    expect(await applicable("placement=cart&audience=pro")).toEqual([newer, older]);

    await admin().put(`${SUGGESTIONS}/order`).send({ order: "priority" }).expect(204);
    const order = jsonBody<StaffSuggestionOrderView>(
      await admin().get(`${SUGGESTIONS}/order`).expect(200),
    );
    expect(order.order).toBe("priority");
    expect(await applicable("placement=cart&audience=pro")).toEqual([older, newer]);
    expect(await applicable("placement=home")).toEqual([]);
  });

  it("rend des chiffres à zéro pour une règle que la boutique n'a pas encore montrée", async () => {
    const id = await create(croissantRule());
    const day = serviceDay(0);
    const response = await admin().get(`${SUGGESTIONS}/counters?from=${day}&to=${day}`).expect(200);
    expect(jsonBody<StaffSuggestionCountersView[]>(response)).toEqual([
      { ruleId: id, shown: 0, clicked: 0, added: 0 },
    ]);
  });

  it("estime les commandées au plafond des ajouts, et le CA au prix HT moyen du jour (RS6)", async () => {
    const id = await create(croissantRule());
    await beacon(id, "PAI-001-1", "suggestion_shown", 4);
    await beacon(id, "PAI-001-1", "suggestion_clicked", 2);
    await beacon(id, "PAI-001-1", "suggestion_added", 2);
    // 3 baguettes au prix HT du catalogue. Ni l'annulée, ni la saisie du staff ne comptent.
    const threeBaguettesHt = await seedSale("PAI-001-1", 3);
    await seedSale("PAI-001-1", 10, "cancelled");
    await seedSale("PAI-001-1", 10, "byStaff");
    await seedSale("VIE-001-1", 5);

    const response = await admin().get(`${SUGGESTIONS}/results?days=7`).expect(200);
    const view = jsonBody<StaffSuggestionResultsView>(response);

    expect(view).toMatchObject({ days: 7, to: serviceDay(0) });
    expect(view.rules).toEqual([
      {
        ruleId: id,
        shown: 4,
        clicked: 2,
        added: 2,
        orderedEstimate: 2,
        addRateBasisPoints: 5000,
        // Deux pièces au prix HT moyen du jour (le total des trois, divisé), arrondi.
        revenueEstimateCents: Math.round((threeBaguettesHt * 2) / 3),
      },
    ]);
    expect(view.computed.map((row) => [row.kind, row.orderedEstimate])).toEqual([
      ["bought_with", 0],
      ["usuals", 0],
    ]);
  });

  it("partage une pièce entre une règle et « souvent pris avec » le même jour : 1 pièce, pas 2", async () => {
    const id = await create(croissantRule());
    const boughtWith = { source: "data", placement: "bought_with" } as const;
    await beacon(id, "PAI-001-1", "suggestion_shown", 1);
    await beacon(id, "PAI-001-1", "suggestion_added", 1);
    await beacon(id, "PAI-001-1", "suggestion_shown", 2, boughtWith);
    await beacon(id, "PAI-001-1", "suggestion_added", 1, boughtWith);
    const oneBaguetteHt = await seedSale("PAI-001-1", 1);

    const view = jsonBody<StaffSuggestionResultsView>(
      await admin().get(`${SUGGESTIONS}/results?days=7`).expect(200),
    );

    const rule = view.rules.find((row) => row.ruleId === id);
    const computed = view.computed.find((row) => row.kind === "bought_with");
    expect(computed).toMatchObject({ shown: 2, clicked: 0, added: 1, addRateBasisPoints: 5000 });
    expect((rule?.orderedEstimate ?? 0) + (computed?.orderedEstimate ?? 0)).toBe(1);
    expect((rule?.revenueEstimateCents ?? 0) + (computed?.revenueEstimateCents ?? 0)).toBe(
      oneBaguetteHt,
    );
  });

  it("rend 30 jours par défaut et refuse une autre période", async () => {
    const view = jsonBody<StaffSuggestionResultsView>(
      await admin().get(`${SUGGESTIONS}/results`).expect(200),
    );
    expect(view.days).toBe(30);
    await admin().get(`${SUGGESTIONS}/results?days=14`).expect(400);
  });

  it("ferme ses routes à qui n'a pas lfc_suggestions, et l'écriture à qui ne fait que lire", async () => {
    const outsider = await staffWith(ctx, "sans-suggestions", [
      { resource: "b2b_orders", action: "read" },
    ]);
    const reader = await staffWith(ctx, "lecteur-suggestions", [
      { resource: "lfc_suggestions", action: "read" },
    ]);
    await ctx.asSub(outsider).get(SUGGESTIONS).expect(403);
    await ctx.asSub(reader).get(SUGGESTIONS).expect(200);
    await ctx.asSub(outsider).get(`${SUGGESTIONS}/results`).expect(403);
    await ctx.asSub(reader).get(`${SUGGESTIONS}/results`).expect(200);
    await ctx
      .asSub(reader)
      .post(SUGGESTIONS)
      .set(INTENT_KEY, freshIntent())
      .send(croissantRule())
      .expect(403);
    await ctx.asSub(reader).put(`${SUGGESTIONS}/order`).send({ order: "priority" }).expect(403);
  });
});

describe("les conditions d'une règle (RS8)", () => {
  const conditions = {
    weekdays: ["mon", "tue", "wed", "thu", "fri"] as ("mon" | "tue" | "wed" | "thu" | "fri")[],
    hours: { from: "07:00", to: "11:00" },
    minCartTotalCents: 2_000,
    cartWithoutFamilyId: E2E_FAMILIES.VIE.id,
    pickupAddressIds: null,
  };

  it("s'écrivent, se relisent telles quelles, et une règle d'avant n'en a aucune", async () => {
    const posed = await create(croissantRule({ conditions }));
    const bare = await create(croissantRule({ suggestedSkus: ["PAT-001-1"] }));

    const rules = await list();

    expect(rules.find((rule) => rule.id === posed)?.conditions).toEqual(conditions);
    expect(rules.find((rule) => rule.id === bare)?.conditions).toEqual({
      weekdays: null,
      hours: null,
      minCartTotalCents: null,
      cartWithoutFamilyId: null,
      pickupAddressIds: null,
    });
  });

  it("refuse un point de retrait inconnu et une plage qui passe minuit, sans rien écrire", async () => {
    const unknownSite = await admin()
      .post(SUGGESTIONS)
      .set(INTENT_KEY, freshIntent())
      .send(croissantRule({ conditions: { ...conditions, pickupAddressIds: ["site-inconnu"] } }))
      .expect(400);
    const overnight = await admin()
      .post(SUGGESTIONS)
      .set(INTENT_KEY, freshIntent())
      .send(croissantRule({ conditions: { ...conditions, hours: { from: "22:00", to: "02:00" } } }))
      .expect(400);

    expect(unknownSite.body).toMatchObject({ code: "suggestions.site_unknown" });
    expect(overnight.body).toMatchObject({ code: "suggestions.hours_reversed" });
    expect(await list()).toEqual([]);
  });
});
