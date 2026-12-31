/**
 * E2E de **« Au compte » pour un client prélevé**, du réglage à la banque
 * (`plan-facture-libre-au-prelevement.md`, P3).
 *
 * Ce que seul le vrai serveur prouve : la facture part à part, puis le lot du
 * client la prend avec sa facture du mois, sur UNE ligne ; l'avoir et le
 * prélèvement ne se contredisent jamais ; et rien ne s'ouvre sans le réglage.
 */
import { instantToLocal } from "@lfd/contracts";
import type { ManualInvoiceDetailView, ManualOnAccountTermsView } from "@lfd/backoffice-contracts";

import {
  clock,
  closesAt,
  COLLECTION,
  ctx,
  depositedLine,
  HOUR_MS,
  invoicedPayer,
  nextMonthConstitution,
  RETURNS,
  setUpEntity,
  signal,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

useCollectionReturnScene();

const ROUTE = "/admin/accounting/manual-invoices";

async function openDirectDebit(entityId: string): Promise<void> {
  await staff()
    .put(`/admin/accounting/manual-invoice-settings/${entityId}`)
    .send({
      paymentDueDays: 30,
      defaultPaymentChoice: "transfer",
      quoteValidityDays: 30,
      sundryCustomersLedgerCode: null,
      directDebitOpen: true,
    })
    .expect(204);
}

async function terms(entityId: string, companyId: string): Promise<ManualOnAccountTermsView> {
  return jsonBody<ManualOnAccountTermsView>(
    await staff()
      .get(`${ROUTE}/on-account-terms?legalEntityId=${entityId}&companyId=${companyId}`)
      .expect(200),
  );
}

function issue(entityId: string, companyId: string) {
  return staff()
    .post(ROUTE)
    .set(INTENT_KEY, freshIntent())
    .send({
      legalEntityId: entityId,
      activityId: "btob-sales-pf",
      buyer: { kind: "company", companyId },
      deliveredOn: instantToLocal(clock.now()).day,
      payment: { choice: "on_account" },
      entries: [
        {
          kind: "line",
          line: {
            label: "Buffet",
            quantityThousandths: 1_000,
            unitPriceMillicents: 18_000_000,
            vatRate: 10,
          },
        },
      ],
    });
}

function credit(invoiceId: string, amount: { total: true } | { amountCents: number }) {
  return staff()
    .post(`${ROUTE}/${invoiceId}/credit-notes`)
    .set(INTENT_KEY, freshIntent())
    .send({ ...amount, reason: "Buffet réduit" });
}

async function detail(invoiceId: string): Promise<ManualInvoiceDetailView> {
  return jsonBody<ManualInvoiceDetailView>(await staff().get(`${ROUTE}/${invoiceId}`).expect(200));
}

async function scene() {
  const entityId = await setUpEntity(staff);
  const payer = await invoicedPayer(ctx, staff, entityId, closesAt);
  await openDirectDebit(entityId);
  const { id } = jsonBody<{ id: string }>(await issue(entityId, payer).expect(201));
  await ctx.drain();
  return { entityId, payer, id };
}

describe("« Au compte » pour un client prélevé", () => {
  it("fermé tant que la société ne l'a pas ouvert : l'écran le dit, l'émission le refuse", async () => {
    const entityId = await setUpEntity(staff);
    const payer = await invoicedPayer(ctx, staff, entityId, closesAt);

    const shown = await terms(entityId, payer);
    expect(shown).toMatchObject({ means: "sepa_debit", collectionDay: null });
    expect(shown.refusal).toContain("est fermé pour cette société");
    const refused = await issue(entityId, payer).expect(409);
    expect(refused.text).toContain("est fermé pour cette société");
    expect(await ctx.prisma.invoiceCollection.count()).toBe(0);
  });

  it("deux factures, un seul débit, au jour que l'écran annonçait", async () => {
    const { entityId, payer, id } = await scene();
    const { collectionDay } = await terms(entityId, payer);
    expect((await detail(id)).collection).toEqual({
      state: "due",
      day: collectionDay,
      debited: false,
    });

    const { batchId } = await depositedLine(entityId);

    const lines = await ctx.prisma.collectionBatchLine.findMany({
      where: { batchId },
      include: { invoices: true, batch: true },
    });
    expect(lines).toHaveLength(1);
    const [line] = lines;
    const invoices = await ctx.prisma.invoice.findMany({ where: { payerCompanyId: payer } });
    expect(line?.invoices.map((link) => link.invoiceId).sort()).toEqual(
      invoices.map((invoice) => invoice.id).sort(),
    );
    expect(line?.amountCents).toBe(
      invoices.reduce((sum, { totalTtcCents }) => sum + totalTtcCents, 0),
    );
    expect(line?.manualInvoicesCents).toBe(19_800);
    expect(line?.batch.requestedCollectionDay?.toISOString().slice(0, 10)).toBe(collectionDay);
    expect((await detail(id)).collection).toEqual({
      state: "collected",
      day: collectionDay,
      debited: true,
    });
  });

  it("créditée en partie après son prélèvement puis rejetée, elle ne redébite que le reste", async () => {
    const { entityId, id } = await scene();
    const { batchId } = await depositedLine(entityId);
    await credit(id, { amountCents: 5_000 }).expect(201);

    const returnId = await signal(batchId);
    await credit(id, { amountCents: 1_000 }).expect(409);
    await staff().post(`${RETURNS}/${returnId}/represent`).expect(204);
    await nextMonthConstitution(entityId, 201);

    const again = await ctx.prisma.collectionBatchLine.findFirstOrThrow({
      where: { batchId: { not: batchId } },
    });
    expect(again.manualInvoicesCents).toBe(14_800);
  });

  it("créditée en entier après son prélèvement : la fiche dit qu'elle a été débitée", async () => {
    const { entityId, id } = await scene();
    await depositedLine(entityId);

    await credit(id, { total: true }).expect(201);

    expect((await detail(id)).collection).toEqual({
      state: "nothing_due",
      day: null,
      debited: true,
    });
  });

  it("annulée par un avoir total, elle ne part pas avec le lot du client", async () => {
    const { entityId, id } = await scene();
    await credit(id, { amountCents: 5_000 }).expect(409);
    await credit(id, { total: true }).expect(201);

    const { batchId } = await depositedLine(entityId);

    const line = await ctx.prisma.collectionBatchLine.findFirstOrThrow({ where: { batchId } });
    expect(line).toMatchObject({ manualInvoiceCount: 0, manualInvoicesCents: 0 });
    expect((await detail(id)).collection).toMatchObject({ state: "nothing_due" });
  });

  it("avoir et lot au même instant : jamais créditée ET débitée", async () => {
    const { entityId, id } = await scene();
    await staff()
      .post("/admin/accounting/monthly-invoices")
      .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
      .expect(200);
    clock.set(new Date(closesAt.getTime() + 2 * HOUR_MS));

    const [credited] = await Promise.all([
      credit(id, { total: true }),
      staff()
        .post(`${COLLECTION}/batches`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId: entityId }),
    ]);

    const { state } = await ctx.prisma.invoiceCollection.findUniqueOrThrow({
      where: { invoiceId: id },
    });
    expect(state).toBe(credited.status === 201 ? "nothing_due" : "batched");
    const line = await ctx.prisma.collectionBatchLine.findFirstOrThrow();
    expect(line.manualInvoicesCents).toBe(credited.status === 201 ? 0 : 19_800);
  });

  it("ne se range pas hors circuits : elle serait encaissée sans compta", async () => {
    const { id } = await scene();

    const refused = await staff()
      .post(`${ROUTE}/${id}/activity`)
      .set(INTENT_KEY, freshIntent())
      .send({ activityId: "outside-ledger" })
      .expect(409);

    expect(refused.text).toContain("hors circuits");
  });
});
