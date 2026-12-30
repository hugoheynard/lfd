import { InvoiceCollection } from "../../../domain/entities/invoice-collection.js";
import { NothingToCollectError } from "../../../domain/errors/collection-errors.js";
import {
  ENTITY_ID,
  STAFF_AUTHOR,
  mandate,
  order,
} from "../../../domain/services/__tests__/collection-fixtures.js";
import { CancelCollectionBatchCommand } from "../cancel-collection-batch.command.js";
import { ConstituteCollectionBatchesCommand } from "../constitute-collection-batches.command.js";
import { world } from "./collection-world.js";

/**
 * Le lot de prélèvement et les factures libres : ce qu'il attend, ce qu'il
 * prend, ce qu'il rend. L'horloge du monde est au 2 octobre ; le lot est celui
 * de la clôture de septembre.
 */
const paris = (day: string): Date => new Date(`${day}T00:00:00.000+02:00`);

function awaiting(w: ReturnType<typeof world>, issuedAt: Date): InvoiceCollection {
  const invoice = InvoiceCollection.await({
    invoiceId: "inv_free",
    invoiceNumber: "FA-9",
    amountCents: 19_800,
    issuedAt,
  });
  w.invoices.saved.set(invoice.invoiceId, invoice);
  w.manual.payerId = "c_port";
  w.mandates.mandates = [mandate("c_port"), mandate("c_quai")];
  return invoice;
}

function constitute(w: ReturnType<typeof world>): Promise<readonly string[]> {
  return w.constitute.execute(
    new ConstituteCollectionBatchesCommand(ENTITY_ID, STAFF_AUTHOR, null, null),
  );
}

const stateOf = (w: ReturnType<typeof world>) =>
  w.invoices.saved.get("inv_free")?.toPersistence().state;

describe("la constitution d'un lot et une facture libre", () => {
  it("constitue un lot pour elle seule, et la lie à sa ligne", async () => {
    const w = world();
    awaiting(w, paris("2026-09-12"));

    const [batchId] = await constitute(w);

    expect(w.batches.saved.get(batchId ?? "")?.lines).toMatchObject([
      { amountCents: 19_800, orderIds: [], manualInvoices: { count: 1, totalCents: 19_800 } },
    ]);
    expect(w.invoices.saved.get("inv_free")?.toPersistence()).toMatchObject({
      state: "batched",
      batchId,
      lineRank: 1,
    });
  });

  it("la verrouille après les bons : l'ordre de tous les gestes", async () => {
    const w = world();
    awaiting(w, paris("2026-09-12"));
    w.candidates.orders = [order("c_port")];

    await constitute(w);

    const rows = w.steps.log.findIndex((step) => step.startsWith("lock:rows:"));
    expect(rows).toBeGreaterThanOrEqual(0);
    expect(w.steps.log.indexOf("lock:manual-invoices")).toBeGreaterThan(rows);
  });

  it("émise après la clôture, elle attend le lot suivant", async () => {
    const w = world();
    awaiting(w, paris("2026-10-01"));

    await expect(constitute(w)).rejects.toThrow(NothingToCollectError);
    expect(stateOf(w)).toBe("due");
  });

  it("un client à la semaine ne fait pas débiter à part celle d'un client au mois", async () => {
    const w = world([
      {
        payerCompanyId: "c_quai",
        segments: [
          { effectiveFrom: paris("2026-09-01"), mode: "weekly", writtenAt: paris("2026-09-01") },
        ],
      },
    ]);
    // Le lundi 21 septembre : une clôture de c_quai, pas de c_port.
    w.clock.set(new Date("2026-09-21T09:00:00.000Z"));
    awaiting(w, paris("2026-09-12"));

    await expect(constitute(w)).rejects.toThrow(NothingToCollectError);
    expect(stateOf(w)).toBe("due");
  });

  it("écartée, elle se représente au lot suivant", async () => {
    const w = world();
    awaiting(w, paris("2026-09-12"));
    w.mandates.mandates = [];

    expect(await constitute(w)).toEqual([]);
    expect(stateOf(w)).toBe("excluded");

    w.mandates.mandates = [mandate("c_port")];
    expect(await constitute(w)).toHaveLength(1);
    expect(stateOf(w)).toBe("batched");
  });

  it("annuler le lot la rend à prélever", async () => {
    const w = world();
    awaiting(w, paris("2026-09-12"));
    const [batchId] = await constitute(w);

    await w.cancel.execute(new CancelCollectionBatchCommand(batchId ?? "", "staff_1"));

    expect(w.invoices.saved.get("inv_free")?.toPersistence()).toMatchObject({
      state: "due",
      batchId: null,
    });
  });
});
