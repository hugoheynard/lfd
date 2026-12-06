/**
 * E2E — **le pointage retient la facture** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai serveur prouve :
 * - un payeur au mensuel, deux bons soldés dont un pointé : la facture du mois
 *   est retenue (`order_not_pointed`), la vue par clôture la dit « retenue » ;
 *   on pointe le second par sa route, et « Émettre » (la route de la facture,
 *   rejouée pour cette clôture) la fait partir ;
 * - un bon soldé AVANT l'allumage du blocage le retient aussi ;
 * - un rattrapage enregistré après un pointage le fait tomber, dans son unité ;
 * - le réglage éteint : rien n'est retenu, et le geste est journalisé ;
 * - un payeur public sur devis de période retenu : ni devis, ni facture ;
 * - le pointage refusé en entier sur un bon fautif, l'index partiel et le
 *   déclencheur d'ajout seul ;
 * - les droits (403).
 *
 * Le réglage est posé par Prisma au début du mois, avant les bons ; la route
 * l'allume à l'instant du geste, éprouvé à part. Aucune date absolue : le mois est le
 * précédent du jour du test, l'horloge celle de la scène.
 */
import {
  type MonthlyInvoiceReportView,
  type LivePointagesView,
  type PointageClosurePayerView,
  type PointageClosuresView,
  type PointageHoldView,
} from "@lfd/backoffice-contracts";

import { AdjustmentDraft } from "../src/lafoliecoffee/accounting/adjustments/domain/entities/adjustment-draft.js";
import { AdjustmentDraftRepository } from "../src/lafoliecoffee/accounting/adjustments/domain/ports/adjustment-draft.repository.js";
import { CustomerRole } from "../src/platform/database/client/client.js";
import { transferSinceMonthStart } from "./bank-transfer-scene.js";
import {
  closesAt,
  ctx,
  DAY_MS,
  invoicedPayer,
  month,
  readerStaff,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { jsonBody, serviceDay } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser, handOver } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { placeServedOrder, type ServedOrder } from "./served-order.js";

useCollectionReturnScene();

const MONTHLY = "/admin/accounting/monthly-invoices";
const CLOSURES = "/admin/accounting/adjustments/closures";
const HOLD = "/admin/accounting/settings/pointage";
/** Le SKU que `placeServedOrder` commande, et que la mercuriale cite. */
const CITED = "VIE-001-1";

/** Le blocage allumé au début du mois : tous les bons du mois sont tenus d'être pointés. */
async function holdSinceMonthStart(): Promise<void> {
  const startsAt = month.cycle().startsAt;
  await ctx.prisma.orderPointageHold.create({
    data: { id: "pointage", holds: true, enabledFrom: startsAt, updatedAt: startsAt },
  });
}

/** Un bon de ce payeur, servi `daysBefore` jours avant la clôture, remis et soldé. */
async function served(companyId: string, daysBefore: number): Promise<ServedOrder> {
  const owner = await ctx.prisma.membership.findFirstOrThrow({
    where: { companyId },
    select: { userId: true },
  });
  const servedAt = new Date(closesAt.getTime() - daysBefore * DAY_MS);
  const order = await placeServedOrder(ctx, { buyerUserId: owner.userId, companyId, servedAt });
  await handOver(ctx.prisma, { ...order, createdAt: servedAt });
  return order;
}

async function ordersOf(
  companyId: string,
): Promise<readonly { id: string; orderNumber: string }[]> {
  return ctx.prisma.order.findMany({
    where: { companyId },
    orderBy: { orderNumber: "asc" },
    select: { id: true, orderNumber: true },
  });
}

function point(companyId: string, orderIds: readonly string[], status = 204) {
  return staff()
    .post(`${CLOSURES}/${closesAt.toISOString()}/companies/${companyId}/pointage`)
    .set(INTENT_KEY, freshIntent())
    .send({ orderIds, note: "vu au téléphone" })
    .expect(status);
}

async function issue(entityId: string): Promise<MonthlyInvoiceReportView> {
  const response = await staff()
    .post(MONTHLY)
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  return jsonBody<MonthlyInvoiceReportView>(response);
}

async function closuresOf(entityId: string): Promise<PointageClosuresView> {
  const from = new Date(closesAt.getTime() - 2 * DAY_MS).toISOString().slice(0, 10);
  const to = new Date(closesAt.getTime() + 2 * DAY_MS).toISOString().slice(0, 10);
  return jsonBody<PointageClosuresView>(
    await staff().get(`${CLOSURES}?entityId=${entityId}&from=${from}&to=${to}`).expect(200),
  );
}

describe("le pointage retient la facture du payeur", () => {
  it("retenue tant qu'un bon n'est pas pointé ; pointée, « Émettre » la fait partir", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await served(payerId, 4);
    await holdSinceMonthStart();
    const [first, second] = await ordersOf(payerId);
    await point(payerId, [first?.id ?? ""]);

    const before = await closuresOf(entityId);
    const [closure] = before.closures;
    expect(before.hold.holds).toBe(true);
    expect(closure).toMatchObject({ closesAt: closesAt.toISOString(), toPointCount: 1 });
    expect(closure?.groups[0]).toMatchObject({
      payerCompanyId: payerId,
      orderCount: 2,
      toPointCount: 1,
      verdict: "retained",
      orderBlockers: ["order_not_pointed"],
    });

    const retained = await issue(entityId);
    expect(retained.issued).toEqual([]);
    expect(retained.blocked.map((blocked) => blocked.payerCompanyId)).toEqual([payerId]);
    expect(retained.blocked[0]?.message).toContain(
      `1 bon(s) ne sont pas pointés : ${second?.orderNumber ?? "?"}`,
    );
    expect(await ctx.prisma.invoice.count()).toBe(0);

    const detail = jsonBody<PointageClosurePayerView>(
      await staff()
        .get(`${CLOSURES}/${closesAt.toISOString()}/companies/${payerId}?entityId=${entityId}`)
        .expect(200),
    );
    expect(detail.groups[0]?.retainedMessage).toContain("ne sont pas pointés");
    // Rangés dans l'ordre de l'émission (la passation), pas du numéro.
    const marks = (detail.groups[0]?.orders ?? []).map((order) => ({
      number: order.orderNumber,
      held: order.heldForPointage,
      pointed: order.pointage?.note ?? null,
    }));
    expect(marks).toEqual(
      expect.arrayContaining([
        { number: first?.orderNumber, held: false, pointed: "vu au téléphone" },
        { number: second?.orderNumber, held: true, pointed: null },
      ]),
    );
    expect(marks).toHaveLength(2);

    // La colonne « Pointée » des listes : une lecture pour la page.
    const live = jsonBody<LivePointagesView>(
      await staff()
        .get(
          `/admin/accounting/adjustments/pointages?orderIds=${first?.id ?? ""},${second?.id ?? ""}`,
        )
        .expect(200),
    );
    expect(live.pointages.map((pointage) => pointage.orderId)).toEqual([first?.id]);

    await point(payerId, [first?.id ?? "", second?.id ?? ""]);
    const resumed = await issue(entityId);

    expect(resumed.issued.map((issued) => issued.payerCompanyId)).toEqual([payerId]);
    expect(await ctx.prisma.orderPointage.count({ where: { retractedAt: null } })).toBe(2);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "order_pointage.pointed" },
      select: { payload: true },
    });
    expect(facts.map((fact) => fact.payload)).toEqual([
      expect.objectContaining({ orders: [first?.orderNumber] }),
      expect.objectContaining({ orders: [second?.orderNumber] }),
    ]);
  });

  it("🔴 un bon qui porte un brouillon de remplacement vivant le dit (`hasDraft`), dans la liste et le détail", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await served(payerId, 3);
    const [drafted, other] = await ordersOf(payerId);
    // Ouvert par la factory du domaine et le vrai dépôt : le bon de ce semis
    // n'a pas de BL remis, que l'enregistrement par la route exige.
    await ctx.app.get(AdjustmentDraftRepository).save(
      AdjustmentDraft.open({
        id: "draft-badge",
        orderId: drafted?.id ?? "",
        gesture: "substitution",
        payload: {},
        noteContentVersion: 1,
        staffId: "fiche-badge",
        at: closesAt,
      }),
    );

    const detail = jsonBody<PointageClosurePayerView>(
      await staff()
        .get(`${CLOSURES}/${closesAt.toISOString()}/companies/${payerId}?entityId=${entityId}`)
        .expect(200),
    );
    const badges = new Map(
      (detail.groups[0]?.orders ?? []).map((order) => [order.orderId, order.hasDraft]),
    );
    expect(badges.get(drafted?.id ?? "")).toBe(true);
    expect(badges.get(other?.id ?? "")).toBe(false);

    const listed = (await closuresOf(entityId)).closures.flatMap((closure) =>
      closure.groups.flatMap((group) => group.orders ?? []),
    );
    expect(listed.filter((order) => order.hasDraft === true).map((order) => order.orderId)).toEqual(
      [drafted?.id],
    );
  });

  it("🔴 un bon dit les gestes de ses brouillons vivants (`draftGestures`), dans la liste et le détail ; `[]` sans brouillon", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await served(payerId, 3);
    const [drafted, other] = await ordersOf(payerId);
    // Ouverts par la factory du domaine et le vrai dépôt, comme le badge.
    for (const gesture of ["supplement", "delivered_correction"] as const) {
      await ctx.app.get(AdjustmentDraftRepository).save(
        AdjustmentDraft.open({
          id: `draft-${gesture}`,
          orderId: drafted?.id ?? "",
          gesture,
          payload: {},
          noteContentVersion: 1,
          staffId: "fiche-badge",
          at: closesAt,
        }),
      );
    }

    const detail = jsonBody<PointageClosurePayerView>(
      await staff()
        .get(`${CLOSURES}/${closesAt.toISOString()}/companies/${payerId}?entityId=${entityId}`)
        .expect(200),
    );
    const marks = new Map(
      (detail.groups[0]?.orders ?? []).map((order) => [
        order.orderId,
        { hasDraft: order.hasDraft, draftGestures: order.draftGestures },
      ]),
    );
    expect(marks.get(drafted?.id ?? "")).toEqual({
      hasDraft: true,
      draftGestures: ["delivered_correction", "supplement"],
    });
    expect(marks.get(other?.id ?? "")).toEqual({ hasDraft: false, draftGestures: [] });

    const listed = (await closuresOf(entityId)).closures.flatMap((closure) =>
      closure.groups.flatMap((group) => group.orders ?? []),
    );
    const listedMarks = new Map(listed.map((order) => [order.orderId, order.draftGestures]));
    expect(listedMarks.get(drafted?.id ?? "")).toEqual(["delivered_correction", "supplement"]);
    expect(listedMarks.get(other?.id ?? "")).toEqual([]);
    expect(listed.filter((order) => order.draftGestures === undefined)).toEqual([]);
  });

  it("un bon soldé avant l'allumage retient aussi la facture", async () => {
    const entityId = await setUpEntity(staff);
    await invoicedPayer(ctx, staff, entityId, closesAt);
    // Allumé par la route : à l'instant du geste, après le solde du bon.
    await staff().put(HOLD).send({ holds: true }).expect(204);

    const report = await issue(entityId);

    expect(report.issued).toEqual([]);
    expect(report.blocked).toHaveLength(1);
  });

  it("le réglage éteint : rien n'est retenu, et les deux gestes sont journalisés", async () => {
    const entityId = await setUpEntity(staff);
    await invoicedPayer(ctx, staff, entityId, closesAt);
    await holdSinceMonthStart();
    await staff().put(HOLD).send({ holds: false }).expect(204);
    // Rejoué : le même état ne s'écrit ni ne se trace.
    await staff().put(HOLD).send({ holds: false }).expect(204);

    const hold = jsonBody<PointageHoldView>(await staff().get(HOLD).expect(200));
    const report = await issue(entityId);

    expect(hold).toEqual({ holds: false, enabledFrom: month.cycle().startsAt.toISOString() });
    expect(report.blocked).toEqual([]);
    expect(report.issued).toHaveLength(1);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "accounting_settings.pointage_hold_set" },
      }),
    ).toBe(1);
  });

  it("un rattrapage enregistré après un pointage le fait tomber, et la facture le retient", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await holdSinceMonthStart();
    const owner = await ctx.prisma.membership.findFirstOrThrow({
      where: { companyId: payerId },
      select: { userId: true },
    });
    const servedAt = new Date(closesAt.getTime() - 3 * DAY_MS);
    const forgotten = await placeServedOrder(ctx, {
      buyerUserId: owner.userId,
      companyId: payerId,
      servedAt,
    });
    // Aucune route ne pointe un bon pas encore remis : la chute se prouve sur
    // le seul rattrapage qui existe (P3), sur un pointage posé à la main.
    await ctx.prisma.orderPointage.create({
      data: {
        id: "pt-avant",
        orderId: forgotten.id,
        orderReference: forgotten.orderNumber,
        pointedAt: servedAt,
        pointedByStaffId: "fiche-avant",
        note: "",
        intentKey: "avant",
      },
    });

    await staff()
      .post(`/admin/accounting/adjustments/orders/${forgotten.id}/handover`)
      .set(INTENT_KEY, freshIntent())
      .send({ reasonCode: "scan_missed", reason: "", handedOverAt: null })
      .expect(201);
    await ctx.drain();

    const fallen = await ctx.prisma.orderPointage.findUniqueOrThrow({ where: { id: "pt-avant" } });
    expect(fallen).toMatchObject({ retractionCause: "adjusted", retractedByStaffId: null });
    expect(fallen.retractedAt).not.toBeNull();
    await expect(
      ctx.prisma.orderPointage.update({ where: { id: "pt-avant" }, data: { note: "réécrit" } }),
    ).rejects.toThrow(/order_pointage_append_only/u);
    const report = await issue(entityId);
    expect(report.blocked[0]?.message).toContain(forgotten.orderNumber);
  });

  it("refuse le lot en entier sur un bon fautif, et ignore un bon déjà pointé", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const [order] = await ordersOf(payerId);

    const refused = await point(payerId, [order?.id ?? "", "commande-inconnue"], 409);
    expect(jsonBody<{ message: string }>(refused).message).toMatch(
      /la commande commande-inconnue n'est dans aucune facture à venir/u,
    );
    expect(await ctx.prisma.orderPointage.count()).toBe(0);

    await point(payerId, [order?.id ?? ""]);
    await point(payerId, [order?.id ?? ""]);
    expect(await ctx.prisma.orderPointage.count()).toBe(1);

    await staff()
      .post(`/admin/accounting/adjustments/orders/${order?.id ?? ""}/pointage/retraction`)
      .set(INTENT_KEY, freshIntent())
      .expect(204);
    await point(payerId, [order?.id ?? ""]);
    expect(await ctx.prisma.orderPointage.count()).toBe(2);
    expect(await ctx.prisma.orderPointage.count({ where: { retractedAt: null } })).toBe(1);
  });
});

describe("le pointage et le payeur public sur devis", () => {
  it("retenu faute de pointage : ni devis rangé, ni facture", async () => {
    const entityId = await setUpEntity(staff);
    const company = await createCompany(ctx.prisma, { raisonSociale: "Caserne des Alpes" });
    await addBillingAddress(ctx.prisma, company.id);
    await ctx.prisma.company.update({
      where: { id: company.id },
      data: { formeJuridique: "public_state", grantedTerms: ["monthly"] },
    });
    await ctx.prisma.companyChorusRouting.create({
      data: {
        companyId: company.id,
        commitmentRequired: true,
        serviceCodeRequired: false,
        defaultServiceCode: "",
        commitmentTiming: "on_period_quote",
        checkedOn: new Date(`${month.cycle().startsAt.toISOString().slice(0, 10)}T00:00:00.000Z`),
        checkedByStaffId: "staff-e2e",
      },
    });
    await transferSinceMonthStart(entityId, company.id);
    const owner = await createUser(ctx.prisma, {
      auth0Sub: "pointage-army",
      email: "i@caserne.test",
    });
    await attachTo(ctx.prisma, owner.id, company.id, CustomerRole.owner);
    await staff()
      .post(`/admin/pricing/companies/${company.id}/mercuriale`)
      .set(INTENT_KEY, freshIntent())
      .send({
        label: "Tarif convenu de la caserne",
        validFrom: new Date(month.cycle().startsAt.getTime() - DAY_MS).toISOString(),
        validTo: `${serviceDay(60)}T00:00:00.000Z`,
        lines: [{ sku: CITED, unitPriceMillicents: 90_000 }],
      })
      .expect(201);
    await served(company.id, 3);
    await holdSinceMonthStart();

    const report = await issue(entityId);

    expect(report).toMatchObject({ issued: [], quoted: 0 });
    expect(report.blocked[0]?.message).toContain("ne sont pas pointés");
    expect(await ctx.prisma.periodQuote.count()).toBe(0);
    expect(await ctx.prisma.invoice.count()).toBe(0);
  });
});

describe("les droits du pointage", () => {
  it("sans droit sur les rattrapages : la vue et le pointage sont refusés (403)", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await readerStaff(ctx, "compta-lecture", "read");
    const reader = ctx.asSub("compta-lecture");

    await reader.get("/admin/accounting/adjustments/pointages?orderIds=x").expect(403);
    await reader.get(`${CLOSURES}?entityId=${entityId}&from=2020-01-01&to=2020-02-01`).expect(403);
    await reader
      .post(`${CLOSURES}/${closesAt.toISOString()}/companies/${payerId}/pointage`)
      .set(INTENT_KEY, freshIntent())
      .send({ orderIds: ["x"] })
      .expect(403);
    // La lecture de la comptabilité ne règle pas le blocage.
    await reader.get(HOLD).expect(200);
    await reader.put(HOLD).send({ holds: false }).expect(403);
  });
});
