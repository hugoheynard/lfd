/**
 * E2E de **télécharger vaut envoi** (`plan-procedure-simplifiee.md`, § 2.4) et
 * de ses deux sorties. Ce que seul le vrai SQL prouve : l'envoi et le dépôt
 * dans une transaction, un « refaire » qui n'annule rien quand la préparation
 * refuse, l'origine figée du fichier jamais envoyé — et jamais deux lots
 * vivants pour une même facture. Scène : `collection-returns-scene.ts`.
 */
import type { ConstitutedBatchesView } from "@lfd/backoffice-contracts";

import { jsonBody } from "./e2e-harness.js";
import {
  COLLECTION,
  DAY_MS,
  HOUR_MS,
  clock,
  closesAt,
  ctx,
  invoicedPayer,
  nextClosesAt,
  setUpEntity,
  signal,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

useCollectionReturnScene();

const closure = (legalEntityId: string) => ({
  legalEntityId,
  periodClosesAt: closesAt.toISOString(),
});
const send = (entityId: string) =>
  staff().post(`${COLLECTION}/closures/send`).send(closure(entityId));
const redo = (entityId: string, notSentAttested: boolean, key = freshIntent()) =>
  staff()
    .post(`${COLLECTION}/closures/redo`)
    .set(INTENT_KEY, key)
    .send({ ...closure(entityId), notSentAttested });
const neverSent = (batchId: string) =>
  staff().post(`${COLLECTION}/batches/${batchId}/never-sent`).send({ attested: true });

const batches = () => ctx.prisma.collectionBatch.findMany({ orderBy: { id: "asc" } });
const statuses = async (): Promise<readonly string[]> =>
  (await batches()).map((batch) => batch.status);

/** La facture émise, le lot préparé pour la clôture montrée, les avis partis. */
async function prepared(): Promise<{ readonly entityId: string; readonly batchId: string }> {
  const entityId = await setUpEntity(staff);
  await invoicedPayer(ctx, staff, entityId, closesAt);
  await staff()
    .post("/admin/accounting/monthly-invoices")
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  clock.set(new Date(closesAt.getTime() + 2 * HOUR_MS));
  const made = jsonBody<ConstitutedBatchesView>(
    await staff()
      .post(`${COLLECTION}/batches`)
      .set(INTENT_KEY, freshIntent())
      .send(closure(entityId))
      .expect(201),
  );
  await ctx.drain();
  return { entityId, batchId: made.batchIds[0] ?? "" };
}

/** L'échéance du lot, à 10 h. */
async function toDueDay(batchId: string): Promise<void> {
  const batch = await ctx.prisma.collectionBatch.findUniqueOrThrow({ where: { id: batchId } });
  const day = batch.requestedCollectionDay?.toISOString().slice(0, 10) ?? "";
  clock.set(new Date(`${day}T08:00:00.000Z`));
}

describe("envoyer les fichiers d'une clôture", () => {
  it("télécharger vaut dépôt ; une seconde fois, rien n'attend plus", async () => {
    const { entityId, batchId } = await prepared();

    await send(entityId).expect(204);

    const batch = await ctx.prisma.collectionBatch.findUniqueOrThrow({ where: { id: batchId } });
    expect(batch).toMatchObject({ status: "deposited", lastDownloadedAt: clock.now() });
    const orders = await ctx.prisma.orderCollection.findMany();
    expect(orders.map((order) => order.state)).toEqual(["collected"]);
    await send(entityId).expect(409);
  });

  it("échéance atteinte : refusé, et refaire donne une nouvelle date", async () => {
    const { entityId, batchId } = await prepared();
    const before = await ctx.prisma.collectionBatch.findUniqueOrThrow({ where: { id: batchId } });
    await toDueDay(batchId);

    const refused = await send(entityId).expect(409);
    expect(JSON.stringify(refused.body)).toContain("Refaire le fichier");
    expect(await statuses()).toEqual(["constituted"]);

    await redo(entityId, false).expect(201);
    const [old, fresh] = await batches();
    expect([old?.status, fresh?.status]).toEqual(["cancelled", "constituted"]);
    expect(fresh?.requestedCollectionDay?.getTime()).toBeGreaterThan(
      before.requestedCollectionDay?.getTime() ?? 0,
    );
  });
});

describe("préparer la clôture que l'écran montre", () => {
  it("refuse une clôture qui n'est plus la dernière, et « refaire » n'annule alors rien", async () => {
    const { entityId } = await prepared();
    clock.set(new Date(nextClosesAt.getTime() + 2 * HOUR_MS));

    const refused = await redo(entityId, false).expect(409);

    expect(JSON.stringify(refused.body)).toContain("n'est pas la dernière");
    expect(await statuses()).toEqual(["constituted"]);
    const orders = await ctx.prisma.orderCollection.findMany();
    expect(orders.map((order) => order.state)).toEqual(["batched"]);
  });
});

describe("refaire le fichier", () => {
  it("un fichier téléchargé demande d'avoir vérifié sur CENET ; la même clé ne refait pas deux fois", async () => {
    const { entityId, batchId } = await prepared();
    await staff().post(`${COLLECTION}/batches/${batchId}/file.xml`).expect(200);

    await redo(entityId, false).expect(409);
    expect(await statuses()).toEqual(["constituted"]);

    const key = freshIntent();
    const first = jsonBody<ConstitutedBatchesView>(await redo(entityId, true, key).expect(201));
    const second = jsonBody<ConstitutedBatchesView>(await redo(entityId, true, key).expect(201));
    expect(second).toEqual(first);
    expect(await statuses()).toEqual(["cancelled", "constituted"]);
  });
});

describe("« je ne l'ai pas envoyé »", () => {
  it("après l'échéance aussi : les commandes repartent, sous un autre fichier, sans doublon", async () => {
    const { entityId, batchId } = await prepared();
    await send(entityId).expect(204);
    await toDueDay(batchId);
    clock.set(new Date(clock.now().getTime() + 2 * DAY_MS));

    await neverSent(batchId).expect(204);

    const batch = await ctx.prisma.collectionBatch.findUniqueOrThrow({ where: { id: batchId } });
    expect(batch).toMatchObject({ status: "rejected_by_bank", rejectionOrigin: "never_sent" });
    const fact = await ctx.prisma.activityEvent.findFirstOrThrow({
      where: { type: "collection.batch_never_sent" },
    });
    expect(fact.payload).toMatchObject({ releasedOrderCount: 1 });
    await expect(
      ctx.prisma.collectionBatch.update({
        where: { id: batchId },
        data: { rejectionOrigin: "bank" },
      }),
    ).rejects.toThrow(/définitif/u);

    await staff()
      .post(`${COLLECTION}/batches`)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: entityId })
      .expect(201);
    const live = await ctx.prisma.collectionBatchLineInvoice.findMany({
      where: { line: { batch: { status: { notIn: ["cancelled", "rejected_by_bank"] } } } },
    });
    expect(live).toHaveLength(1);
  });

  it("refusé si la remise est attestée signée, ou si la banque a renvoyé une ligne", async () => {
    const { entityId, batchId } = await prepared();
    await neverSent(batchId).expect(409);
    await send(entityId).expect(204);
    const attestations = `${COLLECTION}/batches/${batchId}/attestations`;
    await staff().post(attestations).send({ kind: "remittance_signed" }).expect(201);

    await neverSent(batchId).expect(409);

    await staff()
      .post(`${attestations}/withdrawn`)
      .send({ kind: "remittance_signed", note: "cochée par erreur" })
      .expect(201);
    await signal(batchId);
    const refused = await neverSent(batchId).expect(409);
    expect(JSON.stringify(refused.body)).toContain("Boulangerie du Port");
    expect(await statuses()).toEqual(["deposited"]);
  });
});

describe("la procédure simplifiée", () => {
  const choose = (entityId: string, mode: string) =>
    staff().put(`/admin/accounting/legal-entities/${entityId}/collection-procedure`).send({ mode });
  const file = (batchId: string) => staff().post(`${COLLECTION}/batches/${batchId}/file.xml`);

  it("aucun fichier ne sort avant d'être envoyé ; envoyé, il se retélécharge", async () => {
    const { entityId, batchId } = await prepared();
    await choose(entityId, "simplified").expect(204);

    await file(batchId).expect(409);
    const waiting = await ctx.prisma.collectionBatch.findUniqueOrThrow({ where: { id: batchId } });
    expect(waiting.lastDownloadedAt).toBeNull();

    await send(entityId).expect(204);
    await file(batchId).expect(200);
    await file(batchId).expect(200);
  });

  it("un fichier annulé sans être parti ne sort plus", async () => {
    const { entityId, batchId } = await prepared();
    await choose(entityId, "simplified").expect(204);
    await redo(entityId, false).expect(201);
    await file(batchId).expect(409);
  });

  it("ne se choisit pas tant qu'un fichier téléchargé attend ; le choix se journalise une fois", async () => {
    const { entityId, batchId } = await prepared();
    await file(batchId).expect(200);
    await choose(entityId, "simplified").expect(409);

    await staff().post(`${COLLECTION}/batches/${batchId}/deposit`).expect(204);
    await choose(entityId, "simplified").expect(204);
    await choose(entityId, "simplified").expect(204);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "legal_entity.simplified_collection_enabled" },
    });
    expect(facts).toHaveLength(1);
    await choose(entityId, "autre").expect(400);
  });
});
