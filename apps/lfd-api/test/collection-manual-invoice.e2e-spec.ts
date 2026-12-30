/**
 * E2E d'une **facture libre dans le lot de prélèvement**
 * (`plan-facture-libre-au-prelevement.md`, P2a).
 *
 * Ce que seul le vrai SQL prouve : une ligne de lot sans commande tient en
 * base, la facture suit chaque geste du lot et de la banque dans la même
 * transaction, et une ligne qui n'encaisse rien se refuse toujours.
 *
 * ⚠️ L'émission au prélèvement n'est pas ouverte : la facture est émise par la
 * vraie route, au virement, puis mise en attente de prélèvement par le vrai
 * dépôt. Aucune date absolue : tout part de la clôture calculée par la scène.
 */
import { instantToLocal } from "@lfd/contracts";
import type { CollectionCycleView } from "@lfd/backoffice-contracts";

import { InvoiceCollection } from "../src/lafoliecoffee/accounting/domain/entities/invoice-collection.js";
import { InvoiceCollectionRepository } from "../src/lafoliecoffee/accounting/domain/ports/invoice-collection.repository.js";
import {
  BASE,
  client,
  closesAt,
  collectingEntity,
  constitute,
  ctx,
  cycle,
  DAY_MS,
  mandated,
  orderOf,
  staff,
  stateOf,
  useCollectionBatchScene,
} from "./collection-batch-scene.js";
import { daysAgo, jsonBody } from "./e2e-harness.js";
import { addBillingAddress } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

useCollectionBatchScene();

const RETURNS = "/admin/accounting/collection-returns";

/** Une facture libre en attente de prélèvement, émise deux jours avant la clôture. */
async function awaitingInvoice(entityId: string, companyId: string) {
  await addBillingAddress(ctx.prisma, companyId);
  await ctx.prisma.company.update({
    where: { id: companyId },
    data: { vatNumber: "FR40303265045" },
  });
  const line = {
    label: "Buffet",
    quantityThousandths: 1_000,
    unitPriceMillicents: 18_000_000,
    vatRate: 10,
  };
  const { id } = jsonBody<{ id: string }>(
    await staff()
      .post("/admin/accounting/manual-invoices")
      .set(INTENT_KEY, freshIntent())
      .send({
        legalEntityId: entityId,
        activityId: "btob-sales-pf",
        buyer: { kind: "company", companyId },
        deliveredOn: instantToLocal(new Date()).day,
        payment: { choice: "transfer" },
        entries: [{ kind: "line", line }],
      })
      .expect(201),
  );
  const invoice = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id } });
  await ctx.app.get(InvoiceCollectionRepository, { strict: false }).saveAll([
    InvoiceCollection.await({
      invoiceId: id,
      invoiceNumber: invoice.number,
      amountCents: invoice.totalTtcCents,
      issuedAt: new Date(closesAt.getTime() - 2 * DAY_MS),
    }),
  ]);
  return invoice;
}

async function collectionOf(invoiceId: string) {
  return ctx.prisma.invoiceCollection.findUniqueOrThrow({ where: { invoiceId } });
}

async function deposit(batchId: string): Promise<void> {
  await staff().post(`${BASE}/batches/${batchId}/file.xml`).expect(200);
  await staff().post(`${BASE}/batches/${batchId}/deposit`).expect(204);
}

/** La banque renvoie une ligne : l'identifiant du retour saisi. */
async function returned(batchId: string, rank: number): Promise<string> {
  const response = await staff()
    .post(`${RETURNS}/batches/${batchId}/lines/${String(rank)}`)
    .send({
      kind: "reject",
      reasonCode: "AM04",
      reasonLabel: null,
      returnedOn: daysAgo(0).slice(0, 10),
      feeCents: 0,
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

/** L'entité de la scène, avec ce qu'il faut pour ÉMETTRE : mentions et préfixe. */
async function issuingEntity(): Promise<string> {
  const id = await collectingEntity();
  const entity = `/admin/accounting/legal-entities/${id}`;
  await staff()
    .put(`${entity}/invoice-payment-terms`)
    .send({
      latePenaltyRateBasisPoints: 1_415,
      recoveryIndemnityCents: 4_000,
      earlyPaymentDiscount: "néant",
    })
    .expect(204);
  await staff().put(`${entity}/invoice-prefix`).send({ prefix: "LFD" }).expect(204);
  return id;
}

async function scene() {
  const entity = await issuingEntity();
  const port = await client("Boulangerie du Port");
  await mandated(entity, port);
  return { entity, port, invoice: await awaitingInvoice(entity, port) };
}

describe("une facture libre dans le lot de prélèvement", () => {
  it("part seule, est déposée, revient impayée, puis se représente", async () => {
    const { entity, invoice } = await scene();

    const [batchId = ""] = await constitute(entity);
    const line = await ctx.prisma.collectionBatchLine.findFirstOrThrow({ where: { batchId } });
    expect(line).toMatchObject({
      orderCount: 0,
      manualInvoiceCount: 1,
      manualInvoicesCents: invoice.totalTtcCents,
      amountCents: invoice.totalTtcCents,
    });
    expect(await collectionOf(invoice.id)).toMatchObject({
      state: "batched",
      batchId,
      lineRank: 1,
    });

    await deposit(batchId);
    expect((await collectionOf(invoice.id)).state).toBe("collected");

    const returnId = await returned(batchId, 1);
    expect((await collectionOf(invoice.id)).state).toBe("returned");

    await staff().post(`${RETURNS}/${returnId}/represent`).expect(204);
    expect(await collectionOf(invoice.id)).toMatchObject({ state: "due", batchId: null });
  });

  /** Deux gestes au même instant sur un retour : un seul juge, l'autre est refusé. */
  it("« représenter » et « réglée autrement » ensemble : jamais réglée ET à prélever", async () => {
    const { entity, port, invoice } = await scene();
    const placed = await orderOf(port);
    const [batchId = ""] = await constitute(entity);
    await deposit(batchId);
    const line = await ctx.prisma.collectionBatchLine.findFirstOrThrow({
      where: { batchId, manualInvoiceCount: 1 },
    });
    const returnId = await returned(batchId, line.rank);

    const outcomes = await Promise.all([
      staff().post(`${RETURNS}/${returnId}/represent`),
      staff().post(`${RETURNS}/${returnId}/settle-otherwise`).send({ note: "chèque 12" }),
    ]);

    expect(outcomes.map(({ status }) => status).sort()).toEqual([204, 409]);
    const { resolution } = await ctx.prisma.collectionReturn.findUniqueOrThrow({
      where: { id: returnId },
    });
    expect((await collectionOf(invoice.id)).state).toBe(
      resolution === "represented" ? "due" : "settled_otherwise",
    );
    expect(await stateOf(placed.id)).toBe("collected");
  });

  it("part dans le même lot que les commandes du client, et l'annulation rend les deux", async () => {
    const { entity, port, invoice } = await scene();
    const placed = await orderOf(port);

    const [batchId = ""] = await constitute(entity);
    const view: CollectionCycleView = await cycle(entity);
    const lines = view.batches[0]?.lines ?? [];
    expect(lines.map((line) => line.invoiceNumbers).flat()).toContain(invoice.number);
    expect(lines.reduce((sum, line) => sum + line.amountCents, 0)).toBe(
      placed.totalCents + invoice.totalTtcCents,
    );

    await staff().post(`${BASE}/batches/${batchId}/cancel`).expect(204);
    expect((await collectionOf(invoice.id)).state).toBe("due");
    expect(await stateOf(placed.id)).toBe("due");
  });

  it("un fichier rejeté par la banque la rend à prélever", async () => {
    const { entity, invoice } = await scene();
    const [batchId = ""] = await constitute(entity);
    await deposit(batchId);

    await staff()
      .post(`${BASE}/batches/${batchId}/rejected-by-bank`)
      .send({ attested: true, reason: "Fichier illisible" })
      .expect(204);

    expect(await collectionOf(invoice.id)).toMatchObject({ state: "due", batchId: null });
  });

  it("la base refuse toujours une ligne qui n'encaisse rien", async () => {
    const { entity } = await scene();
    const [batchId = ""] = await constitute(entity);

    await expect(
      ctx.prisma.collectionBatchLine.updateMany({
        where: { batchId },
        data: { manualInvoiceCount: 0, manualInvoicesCents: 0 },
      }),
    ).rejects.toThrow(/collection_batch_line_collects/u);
  });
});
