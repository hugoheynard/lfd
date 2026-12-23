/**
 * E2E des **ventes aux particuliers dans l'export comptable**
 * (`documentation/comptabilite/facturation/export-comptable-ve3.md`).
 *
 * Ce que seul le vrai SQL prouve : une vente ou un mouvement ne part qu'une
 * fois, sous deux gestes simultanés comme par une écriture directe ; le canal
 * d'une facture carte se lit sur le paiement de sa commande ; la base refuse
 * la facture d'un particulier. Les commandes, la facture carte et son avoir
 * passent par les vrais chemins ; les autres pièces sont bâties par le domaine.
 */
import { issueHandBuilt } from "./hand-built-invoice.js";
import { Invoice } from "../src/invoicing/invoice/domain/entities/invoice.js";
import {
  BUYER,
  issueInput,
} from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import type { InvoicePaymentMeans } from "../src/invoicing/invoice/domain/entities/invoice.types.js";
import { LedgerExport } from "../src/lafoliecoffee/accounting/domain/entities/ledger-export.js";
import { LedgerExportRepository } from "../src/lafoliecoffee/accounting/domain/ports/ledger-exports.js";
import { OneOffBuyer } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/entities/one-off-buyer.js";
import {
  OneOffBuyerRepository,
  OneOffBuyerSearch,
} from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/one-off-buyer.repository.js";
import { RetailSale } from "../src/lafoliecoffee/accounting/retail-sales/domain/entities/retail-sale.js";
import { RetailSaleRepository } from "../src/lafoliecoffee/accounting/retail-sales/domain/ports/retail-sale.repository.js";
import { RetailSaleAmounts } from "../src/lafoliecoffee/accounting/retail-sales/domain/value-objects/retail-sale-amounts.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { E2E_CARD_ACCOUNT } from "./card-payments.js";
import { E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { exportedCsv, ledgerExports } from "./ledger-export-gesture.js";
import type { PlacedTestOrder } from "./order-factory.js";
import { STAFF } from "./production-day-fixture.js";
import {
  dashboardRefund,
  deliver,
  pay,
  retailOrder,
  saleOf,
  sellingEntity,
  setStart,
  threeRateLabels,
  today,
} from "./retail-sales-scene.js";
import {
  bootShortfallCardScene,
  proCompany,
  resetScene,
  type CapturingMailer,
  type ScriptedRefunds,
} from "./shortfall-card-refund-scene.js";

const EXPORTS = "/admin/accounting/ledger-exports";
const HEADER = `"Journal";"Date";"N° pièce";"Compte";"Libellé écriture";"Débit";"Crédit";"Canal"`;
const RETAIL = "CLFCCLIENPART";

let ctx: E2eContext;
let mailer: CapturingMailer;
let refunds: ScriptedRefunds;
let seq = 0;

beforeAll(async () => {
  ({ ctx, mailer, refunds } = await bootShortfallCardScene());
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene(ctx, mailer, refunds);
  await threeRateLabels(ctx);
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);

/** Une facture de la société, au moyen dit ; sans moyen, rien à régler. */
async function invoice(
  entityId: string,
  paymentMeans: InvoicePaymentMeans | null,
  buyer = BUYER,
): Promise<Invoice> {
  const issuedOn = today();
  return issueHandBuilt(ctx.app, entityId, issuedOn, (number) => {
    const base = issueInput();
    seq += 1;
    return Invoice.issue(
      issueInput({
        id: `inv_retail_${String(seq)}`,
        number,
        issuedOn,
        dueOn: issuedOn,
        seller: { ...base.seller, legalEntityId: entityId },
        buyer,
        paymentMeans,
        ...(base.sellerFacts === null
          ? {}
          : {
              sellerFacts: {
                ...base.sellerFacts,
                legalEntityId: entityId,
                invoicePrefix: number.prefix,
              },
            }),
        orders: [{ reference: `ORD-R${String(seq)}`, receivedOn: issuedOn }],
      }),
    );
  });
}

async function freezeCodes(...accounts: readonly (readonly [string, string])[]): Promise<void> {
  await staff()
    .post("/admin/accounting/ledger-accounts")
    .set(INTENT_KEY, freshIntent())
    .send({ accounts: accounts.map(([payerCompanyId, code]) => ({ payerCompanyId, code })) })
    .expect(204);
}

const generate = (entityId: string): Promise<{ readonly status: number; readonly body: unknown }> =>
  staff()
    .post(EXPORTS)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId: entityId })
    .then(({ status, body }) => ({ status, body: body as unknown }));

/** Une commande de particulier, payée et remise : sa vente est enregistrée. */
async function sold(): Promise<PlacedTestOrder> {
  const order = await retailOrder(ctx);
  await pay(ctx, order);
  await deliver(ctx, order);
  return order;
}

/** La société, son premier fichier et sa date de départ. */
async function started(): Promise<string> {
  const id = await sellingEntity(ctx);
  await setStart(ctx, id, today()).expect(204);
  return id;
}

interface Row {
  readonly number: string;
  readonly account: string;
  readonly label: string;
  readonly debit: number;
  readonly credit: number;
  readonly channel: string;
}

function rowsOf(csv: string): readonly Row[] {
  expect(csv.startsWith(`\uFEFF${HEADER}\r\n`)).toBe(true);
  const cents = (value: string): number => Number(value.replace(",", "") || "0");
  return csv
    .split("\r\n")
    .slice(1, -1)
    .map((line) => {
      const cells = line.split(";").map((cell) => cell.replaceAll('"', ""));
      expect(cells).toHaveLength(8);
      const [, , number = "", account = "", label = "", debit = "", credit = "", channel = ""] =
        cells;
      return { number, account, label, debit: cents(debit), credit: cents(credit), channel };
    });
}

function expectBalanced(rows: readonly Row[]): void {
  const sum = (field: "debit" | "credit"): number =>
    rows.reduce((total, row) => total + row[field], 0);
  expect(sum("debit")).toBe(sum("credit"));
}

describe("les ventes aux particuliers dans l'export comptable", () => {
  it("un fichier mêle les pièces des pros à chaque moyen, puis les ventes, chacune une fois", async () => {
    const entityId = await sellingEntity(ctx, false);
    const first = await invoice(entityId, { code: "58" });
    const user = await createUser(ctx.prisma, { auth0Sub: "auth0|ledger-pro" });
    const companyId = await proCompany(ctx, user.id);
    await freezeCodes([BUYER.companyId, "CPORT"]);
    await exportedCsv(staff(), entityId, first.toState().number);
    await setStart(ctx, entityId, today()).expect(204);

    const debit = await invoice(entityId, { code: "59", mandateReference: "RUM-PORT-1" });
    const transfer = await invoice(entityId, { code: "58" });
    const link = await invoice(entityId, { code: "48" });
    const proOrder = await retailOrder(ctx, {
      buyerUserId: user.id,
      companyId,
      settlement: "card",
    });
    await pay(ctx, proOrder);
    await deliver(ctx, proOrder);
    await dashboardRefund(ctx, proOrder, "re_pro", 50);
    const cardPieces = await ctx.prisma.invoice.findMany({
      where: { payerCompanyId: companyId },
      orderBy: { rank: "asc" },
    });
    expect(cardPieces.map(({ type }) => type)).toEqual(["380", "381"]);
    await freezeCodes([companyId, "CBOULANGERIE"]);
    const retail = await sold();
    await dashboardRefund(ctx, retail, "re_retail", 700);
    await dashboardRefund(ctx, retail, "re_retail", 700, "failed");

    const csv = await exportedCsv(staff(), entityId);
    const rows = rowsOf(csv);
    expectBalanced(rows);
    const customers = rows.filter(({ account }) => account.startsWith("C"));
    const cardNumbers = cardPieces.map(({ number }) => number);
    expect(customers.map(({ number, account, channel }) => [number, account, channel])).toEqual([
      [debit.toState().number, "CPORT", "prelevement"],
      [transfer.toState().number, "CPORT", "virement"],
      [link.toState().number, "CPORT", "lien"],
      [cardNumbers[0], "CBOULANGERIE", "stripe_lfc"],
      [cardNumbers[1], "CBOULANGERIE", "stripe_lfc"],
      [retail.orderNumber, RETAIL, "stripe_lfc"],
      [retail.orderNumber, RETAIL, "stripe_lfc"],
      [retail.orderNumber, RETAIL, "stripe_lfc"],
    ]);
    const label = `Particulier ${retail.orderNumber}`;
    expect(rows.filter(({ number }) => number === retail.orderNumber).slice(0, 4)).toEqual([
      expect.objectContaining({ account: RETAIL, label, debit: 2_100, credit: 0 }),
      expect.objectContaining({ account: "701412", label, debit: 0, credit: 1_990 }),
      expect.objectContaining({ account: "445702", label, debit: 0, credit: 110 }),
      expect.objectContaining({
        account: RETAIL,
        label: `${label} remboursement`,
        debit: 0,
        credit: 700,
      }),
    ]);
    expect(rows.at(-1)?.label).toBe(`${label} remboursement annulé`);

    const { files } = await ledgerExports(staff());
    expect(files[0]).toMatchObject({
      pieceCount: 8,
      netTtcCents: customers.reduce((total, row) => total + row.debit - row.credit, 0),
      firstNumber: debit.toState().number,
      lastNumber: retail.orderNumber,
    });
    const nothing = await generate(entityId);
    expect(nothing.status).toBe(409);
    expect(nothing.body).toMatchObject({ code: "accounting.ledger_export.nothing_to_export" });
  });

  it("un fichier de ventes seules ; un remboursement d'après part seul, au suivant", async () => {
    const entityId = await started();
    const order = await sold();
    expect((await ledgerExports(staff())).entities).toEqual([
      expect.objectContaining({ legalEntityId: entityId, readyCount: 1, startChoices: null }),
    ]);

    expect(rowsOf(await exportedCsv(staff(), entityId))).toHaveLength(3);
    await dashboardRefund(ctx, order, "re_late", 2_100);
    const second = rowsOf(await exportedCsv(staff(), entityId));

    expect(second.map(({ account, debit, credit }) => [account, debit, credit])).toEqual([
      [RETAIL, 0, 2_100],
      ["701412", 1_990, 0],
      ["445702", 110, 0],
    ]);
    expect((await ledgerExports(staff())).files[0]).toMatchObject({
      pieceCount: 1,
      netTtcCents: -2_100,
      firstNumber: order.orderNumber,
      lastNumber: order.orderNumber,
    });
  });

  it("le premier fichier d'une société ne contient aucune vente", async () => {
    const entityId = await sellingEntity(ctx, false);
    const first = await invoice(entityId, { code: "58" });
    await freezeCodes([BUYER.companyId, "CPORT"]);
    // La date de départ l'interdit : la vente s'écrit donc par son dépôt.
    const order = await retailOrder(ctx);
    const rates = [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }];
    await ctx.app.get(RetailSaleRepository).save(
      RetailSale.record({
        id: "sale_before_first",
        orderId: order.id,
        orderNumber: order.orderNumber,
        legalEntityId: entityId,
        settledOn: today(),
        amounts: RetailSaleAmounts.of(rates),
        paymentAccounts: [E2E_CARD_ACCOUNT],
        recordedAt: new Date(),
        billable: { totalCents: 2_100, vatShares: [{ rate: 5.5, amountCents: 110 }] },
        refunds: [],
      }),
    );

    const csv = await exportedCsv(staff(), entityId, first.toState().number);
    expect(csv).not.toContain(order.orderNumber);
    expect(await ctx.prisma.ledgerExportRetailEntry.count()).toBe(0);
    expect(await exportedCsv(staff(), entityId)).toContain(order.orderNumber);
  });
});

describe("une vente ne part qu'une fois", () => {
  it("sous deux gestes simultanés : un seul fichier la porte", async () => {
    const entityId = await started();
    await sold();

    const answers = await Promise.all([generate(entityId), generate(entityId)]);

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await ctx.prisma.ledgerExportRetailEntry.count()).toBe(1);
  });

  it("la base refuse une vente ou un mouvement déjà parti, et n'en laisse rien changer", async () => {
    const entityId = await started();
    const order = await sold();
    await dashboardRefund(ctx, order, "re_twice", 300);
    await exportedCsv(staff(), entityId);
    const sale = await saleOf(ctx, order.id);
    const entryIds = [sale?.id ?? "", sale?.movements[0]?.id ?? ""];
    const kept = await ctx.prisma.ledgerExportRetailEntry.findMany();
    expect(kept.map(({ entryId }) => entryId).sort()).toEqual([...entryIds].sort());

    for (const entryId of entryIds) {
      // Un second fichier entier, par son dépôt : la clé primaire le refuse.
      const again = LedgerExport.generate({
        id: `export_again_${entryId}`,
        year: new Date().getFullYear(),
        rank: 99,
        legalEntityId: entityId,
        entityName: "La Folie Douce",
        createdAt: new Date(),
        createdByStaffId: E2E_STAFF_ID,
        pieces: [],
        retailEntries: [{ entryId, number: order.orderNumber, signedTtcCents: 2_100 }],
        csv: "VE3",
      });
      await expect(
        ctx.app.get(UnitOfWork).run(() => ctx.app.get(LedgerExportRepository).save(again)),
      ).rejects.toMatchObject({ code: "P2002" });
      // Et la ligne seule, vers un autre fichier existant.
      await expect(
        ctx.prisma.$executeRaw`
          INSERT INTO "public"."ledger_export_retail_entry" ("entry_id", "export_id")
          VALUES (${entryId}, 'export_1')`,
      ).rejects.toThrow(/ledger_export_retail_entry_pkey|already exists|23505/u);
      await expect(
        ctx.prisma.ledgerExportRetailEntry.update({
          where: { entryId },
          data: { exportId: "export_1" },
        }),
      ).rejects.toThrow(/ledger_export_immutable/u);
      await expect(
        ctx.prisma.ledgerExportRetailEntry.delete({ where: { entryId } }),
      ).rejects.toThrow(/ledger_export_immutable/u);
    }
    expect(await ctx.prisma.ledgerExportRetailEntry.findMany()).toEqual(kept);
    expect(await ctx.prisma.ledgerExport.count()).toBe(2);
  });
});

describe("la facture d'un particulier reste hors de l'export", () => {
  it("l'export l'écarte et la compte, la base la refuse, la facture libre l'ignore", async () => {
    const entityId = await started();
    const buyer = OneOffBuyer.register({
      id: "oob_retail_e2e",
      kind: "person",
      name: "Camille Martin",
      legalForm: null,
      siren: null,
      vatNumber: null,
      addressLines: ["3 rue de Boigne", "73000 Chambéry"],
      countryCode: "FR",
      email: null,
      legalEntityId: entityId,
      ledgerChoice: "retail",
      createdAt: new Date(),
      createdByStaffId: E2E_STAFF_ID,
    });
    await ctx.app.get(OneOffBuyerRepository).create(buyer);
    const sale = await invoice(entityId, { code: "58" }, { ...BUYER, companyId: buyer.id });
    const credit = await issueHandBuilt(ctx.app, entityId, today(), (number) =>
      Invoice.creditNote({
        id: "cn_retail_e2e",
        number,
        issuedOn: today(),
        corrected: sale,
        priorCreditNotes: [],
        orders: [],
        lines: sale.toState().lines,
        vat: sale.toState().vat,
      }),
    );

    expect((await ledgerExports(staff())).entities).toEqual([
      expect.objectContaining({ readyCount: 0, blocked: [], retailInvoicesSetAside: 2 }),
    ]);
    expect((await generate(entityId)).status).toBe(409);
    for (const piece of [sale, credit]) {
      const { id, number } = piece.toState();
      await expect(
        ctx.prisma.ledgerExportPiece.create({
          data: { invoiceId: id, invoiceNumber: number, exportId: "export_1" },
        }),
      ).rejects.toThrow(/ledger_export_piece_not_retail/u);
    }
    expect(await ctx.app.get(OneOffBuyerSearch).byName({ text: "camille", limit: 5 })).toEqual([]);
  });

  it("un client ne prend pas le code des particuliers", async () => {
    const entityId = await started();
    await invoice(entityId, { code: "58" });
    const refused = await staff()
      .post("/admin/accounting/ledger-accounts")
      .set(INTENT_KEY, freshIntent())
      .send({ accounts: [{ payerCompanyId: BUYER.companyId, code: RETAIL }] })
      .expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "accounting.ledger_account.reserved_code",
    );
  });
});
