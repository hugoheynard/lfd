/**
 * E2E de **l'encaissement d'une facture libre** (`invoice_collection`,
 * `plan-facture-libre-au-prelevement.md`, P1).
 *
 * Ce que seul le vrai SQL prouve : une facture qui n'est pas libre ne s'y suit
 * pas, une ligne incohérente se refuse en base, et deux gestes sur la même
 * facture se suivent au lieu de l'encaisser deux fois.
 */
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { InvoiceCollection } from "../src/lafoliecoffee/accounting/domain/entities/invoice-collection.js";
import { InvoiceCollectionTransitionError } from "../src/lafoliecoffee/accounting/domain/errors/invoice-collection-errors.js";
import { InvoiceCollectionRepository } from "../src/lafoliecoffee/accounting/domain/ports/invoice-collection.repository.js";
import { InvoiceCollectionLockOutsideTransactionError } from "../src/lafoliecoffee/accounting/infrastructure/prisma-invoice-collection.repository.js";
import { ManualInvoiceActivityRecorder } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/manual-invoice-activities.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";

let ctx: E2eContext;
let repository: InvoiceCollectionRepository;
let uow: UnitOfWork;

beforeAll(async () => {
  ctx = await bootstrapE2e();
  repository = ctx.app.get(InvoiceCollectionRepository, { strict: false });
  uow = ctx.app.get(UnitOfWork, { strict: false });
});

afterAll(async () => {
  await ctx.reset();
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function awaiting(invoiceId: string): InvoiceCollection {
  return InvoiceCollection.await({
    invoiceId,
    invoiceNumber: `FA-${invoiceId}`,
    amountCents: 19_800,
    issuedAt: new Date(),
  });
}

async function collected(...invoiceIds: string[]): Promise<void> {
  const recorder = ctx.app.get(ManualInvoiceActivityRecorder, { strict: false });
  await uow.run(async () => {
    for (const invoiceId of invoiceIds) {
      await recorder.record({ invoiceId, activityId: "btob-sales-pf", recordedAt: new Date() });
    }
    await repository.saveAll(invoiceIds.map(awaiting));
  });
}

describe("l'encaissement d'une facture libre", () => {
  it("se relit tel qu'écrit, et n'est plus ouvert une fois réglé", async () => {
    await collected("b", "a");
    await uow.run(async () => {
      const [first, second] = await repository.lockOpen();
      expect([first?.invoiceId, second?.invoiceId]).toEqual(["a", "b"]);
      first?.exclude("no_mandate", new Date());
      second?.settleOtherwise("chèque 12", { at: new Date(), staffId: "staff_1" });
      await repository.saveAll([first, second].flatMap((it) => it ?? []));
    });
    const open = await uow.run(() => repository.lockOpen());
    expect(open.map((it) => it.toPersistence())).toMatchObject([
      { invoiceId: "a", state: "excluded", exclusionReason: "no_mandate" },
    ]);
  });

  it("ne suit pas une facture qui n'est pas libre", async () => {
    await expect(repository.saveAll([awaiting("facture-de-bons")])).rejects.toThrow();
    expect(await ctx.prisma.invoiceCollection.count()).toBe(0);
  });

  it("refuse une ligne de lot qui n'existe pas", async () => {
    await collected("a");
    await expect(
      uow.run(async () => {
        const [invoice] = await repository.lockAll(["a"]);
        invoice?.batch("lot-inconnu", 1, new Date());
        await repository.saveAll(invoice === undefined ? [] : [invoice]);
      }),
    ).rejects.toThrow();
    expect((await uow.run(() => repository.lockAll(["a"])))[0]?.stateName).toBe("due");
  });

  it.each([
    ["au lot sans ligne", { state: "batched" }],
    ["un lot sans rang", { batchId: "lot" }],
    ["écartée sans raison", { state: "excluded" }],
    ["réglée sans note", { state: "settled_otherwise", settledByStaffId: "s" }],
    ["réglée sans auteur", { state: "settled_otherwise", settledNote: "n" }],
    ["virement non cité", { state: "settled_by_transfer", settledByStaffId: "s" }],
    ["à prélever pour zéro", { amountCents: 0 }],
    ["rien à régler avec un montant", { state: "nothing_due" }],
  ] as const)("la base refuse %s", async (_case, data) => {
    await collected("a");
    await expect(
      ctx.prisma.invoiceCollection.update({ where: { invoiceId: "a" }, data }),
    ).rejects.toThrow(/invoice_collection_/);
  });

  it("deux règlements au même instant : un seul passe", async () => {
    await collected("a");
    const settle = (note: string): Promise<void> =>
      uow.run(async () => {
        const [invoice] = await repository.lockAll(["a"]);
        invoice?.settleOtherwise(note, { at: new Date(), staffId: "staff_1" });
        await repository.saveAll(invoice === undefined ? [] : [invoice]);
      });
    const outcomes = await Promise.allSettled([settle("chèque"), settle("espèces")]);
    expect(outcomes.filter((it) => it.status === "fulfilled")).toHaveLength(1);
    const refused = outcomes.find((it) => it.status === "rejected");
    expect(refused?.reason).toBeInstanceOf(InvoiceCollectionTransitionError);
  });

  it("refuse de verrouiller hors d'une transaction", async () => {
    await expect(repository.lockAll(["a"])).rejects.toThrow(
      InvoiceCollectionLockOutsideTransactionError,
    );
  });
});
