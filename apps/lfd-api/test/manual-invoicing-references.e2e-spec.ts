/**
 * E2E du **référentiel de la facture libre** (`plan-facture-libre.md`, § 2.3,
 * § 2.8, § 2.10) — ce que seul le vrai SQL prouve : l'activité semée par la
 * migration et ses comptes, leur immuabilité, l'acheteur ponctuel qu'on ne
 * supprime pas, la sorte d'acheteur des pièces et le SIREN exigé d'une
 * société au registre des codes. Les jours ne sont comparés qu'entre eux.
 */
import { BTOB_SALES_ACTIVITY_ID } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/entities/accounting-activity.js";
import { OneOffBuyer } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/entities/one-off-buyer.js";
import { ManualInvoiceArticle } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/entities/manual-invoice-article.js";
import { ManualInvoiceArticleCodeTakenError } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/errors/manual-invoicing-reference-errors.js";
import { AccountingActivitiesReader } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/accounting-activity.repository.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoiceActivityRecorder,
} from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/manual-invoice-activities.js";
import {
  ManualInvoiceArticleRepository,
  ManualInvoiceArticlesReader,
} from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/manual-invoice-article.repository.js";
import {
  ManualInvoiceSettingsReader,
  ManualInvoiceSettingsRepository,
} from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import {
  OneOffBuyerRepository,
  OneOffBuyersReader,
} from "../src/lafoliecoffee/accounting/manual-invoicing/domain/ports/one-off-buyer.repository.js";
import { defaultManualInvoiceSettings } from "../src/lafoliecoffee/accounting/manual-invoicing/domain/value-objects/manual-invoice-settings.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";

const AT = new Date(0);
const SEEDED_WHERE = {
  activityId_vatRatePercent_effectiveFrom: {
    activityId: BTOB_SALES_ACTIVITY_ID,
    vatRatePercent: "5.50",
    effectiveFrom: new Date("2000-01-01T00:00:00.000Z"),
  },
} as const;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

describe("l'activité semée par la migration", () => {
  it("est « BTOB - ventes PF », aux comptes de l'export VE3, et survit à la remise à zéro", async () => {
    const [activity] = await ctx.app
      .get(AccountingActivitiesReader)
      .byIds([BTOB_SALES_ACTIVITY_ID]);

    expect(activity?.name).toBe("BTOB - ventes PF");
    expect(activity?.accountFor(20, "2026-12-11")).toBe("701400");
    expect(activity?.accountFor(10, "2026-12-11")).toBe("701401");
    expect(activity?.accountFor(5.5, "2026-12-11")).toBe("701402");
  });

  it("ses comptes datés ne se modifient ni ne s'effacent", async () => {
    await expect(
      ctx.prisma.accountingActivityAccount.update({
        where: SEEDED_WHERE,
        data: { account: "701499" },
      }),
    ).rejects.toThrow("accounting_activity_accounts_immutable");
    await expect(
      ctx.prisma.accountingActivityAccount.delete({ where: SEEDED_WHERE }),
    ).rejects.toThrow("accounting_activity_accounts_immutable");
    const kept = await ctx.prisma.accountingActivityAccount.findUnique({ where: SEEDED_WHERE });
    expect(kept?.account).toBe("701402");
  });
});

describe("le référentiel de la facture libre en base", () => {
  it("un acheteur ponctuel se relit, et ne se supprime pas", async () => {
    const buyer = OneOffBuyer.register({
      id: "buyer_e2e_1",
      kind: "person",
      name: "Camille Martin",
      legalForm: null,
      siren: null,
      vatNumber: null,
      addressLines: ["3 rue de Boigne", "73000 Chambéry"],
      countryCode: "FR",
      email: null,
      legalEntityId: "le_e2e",
      ledgerChoice: "common",
      createdAt: AT,
      createdByStaffId: "staff-e2e",
    });
    await ctx.app.get(OneOffBuyerRepository).create(buyer);

    const [read] = await ctx.app.get(OneOffBuyersReader).byIds([buyer.id]);
    expect(read).toMatchObject({ kind: "person", siren: null, countryCode: "FR" });
    await expect(ctx.prisma.oneOffBuyer.delete({ where: { id: buyer.id } })).rejects.toThrow(
      "one_off_buyer_kept",
    );
  });

  it("un code article est unique, archivé compris ; l'archivé n'est plus proposé", async () => {
    const articles = ctx.app.get(ManualInvoiceArticleRepository);
    const draft = {
      code: "CAFE-1KG",
      label: "Café en grains 1 kg",
      unitCode: "H87",
      defaultUnitPriceMillicents: 2_150_000,
      vatRatePercent: 5.5,
      activityId: BTOB_SALES_ACTIVITY_ID,
      createdAt: AT,
      createdByStaffId: "staff-e2e",
    } as const;
    const first = ManualInvoiceArticle.create({ ...draft, id: "art_e2e_1" });
    await articles.save(first);
    first.archive(AT);
    await articles.save(first);

    expect(await ctx.app.get(ManualInvoiceArticlesReader).active()).toEqual([]);
    await expect(
      articles.save(ManualInvoiceArticle.create({ ...draft, id: "art_e2e_2" })),
    ).rejects.toThrow(ManualInvoiceArticleCodeTakenError);
  });

  it("l'activité d'une pièce libre se relit par lot ; une pièce de bons n'y est pas", async () => {
    await ctx.app.get(ManualInvoiceActivityRecorder).record({
      invoiceId: "inv_free_e2e",
      activityId: BTOB_SALES_ACTIVITY_ID,
      recordedAt: AT,
    });

    const read = await ctx.app
      .get(ManualInvoiceActivitiesReader)
      .activitiesOf(["inv_free_e2e", "inv_orders_e2e"]);
    expect([...read]).toEqual([["inv_free_e2e", BTOB_SALES_ACTIVITY_ID]]);
  });

  it("les réglages d'une société sans réglage sont les défauts ; écrits, ils se relisent", async () => {
    const reader = ctx.app.get(ManualInvoiceSettingsReader);
    expect(await reader.of("le_e2e")).toEqual(defaultManualInvoiceSettings("le_e2e"));

    await ctx.app.get(ManualInvoiceSettingsRepository).save(
      {
        ...defaultManualInvoiceSettings("le_e2e"),
        paymentDueDays: 15,
        sundryCustomersLedgerCode: "C-DIVERS",
      },
      { staffId: "staff-e2e", at: AT },
    );
    expect(await reader.of("le_e2e")).toMatchObject({
      paymentDueDays: 15,
      sundryCustomersLedgerCode: "C-DIVERS",
    });
  });

  it("le registre des codes exige toujours le SIREN d'une société, pas d'un ponctuel", async () => {
    const account = {
      code: "CCAMILLEMARTIN",
      sourceName: "Camille Martin",
      siren: null,
      assignedAt: AT,
      assignedByStaffId: "staff-e2e",
    };
    await expect(
      ctx.prisma.payerLedgerAccount.create({ data: { ...account, payerCompanyId: "company_e2e" } }),
    ).rejects.toThrow("payer_ledger_account_company_siren");
    await expect(
      ctx.prisma.payerLedgerAccount.create({
        data: { ...account, payerCompanyId: "buyer_e2e_1", payerKind: "one_off" },
      }),
    ).resolves.toMatchObject({ siren: null });
  });
});
