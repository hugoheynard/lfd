/**
 * E2E — **la relecture à blanc des pièces v1** (`invoicing:convert-v1
 * --dry-run`, plan `documentation/comptabilite/facturation/plan-bloc-invoicing.md`,
 * § 5.3 et lot B4a).
 *
 * Chaque cas du jeu de la comparaison (§ 9.1) émet une pièce v1 par le vrai
 * chemin, rend son PDF par la route du staff, puis l'outil la traduit en v2,
 * la rend en mémoire et la compare au document archivé : l'empreinte doit
 * être la même, octet pour octet. Rien n'est écrit — la pièce reste v1.
 *
 * Avec `LFD_INVOICE_V2_FIXTURE_OUT`, la spec réécrit la fixture du format v2
 * (`invoicing-convert-v1-scene.ts`). Aucune date absolue.
 */
import {
  bonHandedOverAtCounter,
  BAGUETTE,
  CROISSANT,
  francoDelivery,
  paidCardOrder,
  PAIN_AU_CHOCOLAT,
  partialRefund,
  priceAndBasketDiscounts,
  publicPayer,
  substituteTwoCroissants,
} from "./invoicing-compare-cases.js";
import {
  accountCustomer,
  activeMandate,
  beforeClosure,
  ctx,
  DAY_MS,
  entity,
  issueMonthly,
  keepPdf,
  monthlyInvoiceOf,
  servedBon,
  staff,
  transferSinceMonthStart,
  useInvoicingCompareScene,
} from "./invoicing-compare-scene.js";
import { dryRunProvesAll, keepV2Fixture } from "./invoicing-convert-v1-scene.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";

useInvoicingCompareScene();

const MANY_BONS = 48;
const BONS_PER_REFERENCE = 4;

async function mandatedCustomer(entityId: string, name: string) {
  const customer = await accountCustomer(name);
  await activeMandate(entityId, customer.companyId);
  return customer;
}

async function painAuChocolatAtTwentyPercent(): Promise<void> {
  const item = await ctx.prisma.catalogItem.findUniqueOrThrow({
    where: { sku: PAIN_AU_CHOCOLAT },
    select: { publicByContext: true },
  });
  const publicByContext = Object.fromEntries(
    Object.entries(item.publicByContext as Record<string, { htMillicents: number }>).map(
      ([key, entry]) => [key, { ...entry, vatRatePercent: 20 }],
    ),
  );
  await ctx.prisma.catalogItem.update({
    where: { sku: PAIN_AU_CHOCOLAT },
    data: { vatRatePercent: 20, publicByContext },
  });
  await ctx.prisma.catalogPriceHistory.updateMany({
    where: { productSku: "VIE-002" },
    data: { vatRatePercent: 20 },
  });
  ctx.app.get(PricingMaterialsCache).invalidate();
}

/** Rend le PDF de la pièce, puis la prouve à blanc : même empreinte, toujours v1. */
async function provesAtTheByte(name: string, invoiceId: string): Promise<void> {
  await keepPdf(name, invoiceId);
  const outcomes = await dryRunProvesAll();
  const { number } = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const outcome = outcomes.find((one) => one.number === number);
  expect(outcome?.level).toBe("sha");
  if (outcome !== undefined) {
    await keepV2Fixture(name, outcome);
  }
  const versions = await ctx.prisma.invoice.findMany({ select: { bodyVersion: true } });
  expect(versions.every((row) => row.bodyVersion === 1)).toBe(true);
}

describe("invoicing:convert-v1 --dry-run — chaque pièce v1 rend son document à l'octet", () => {
  it("facture du mois au prélèvement, plusieurs bons", async () => {
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Boulangerie du Port");
    await servedBon(customer, 6, [{ sku: CROISSANT, quantity: 24 }]);
    await servedBon(customer, 4, [
      { sku: CROISSANT, quantity: 12 },
      { sku: BAGUETTE, quantity: 8 },
    ]);
    await servedBon(customer, 2, [{ sku: PAIN_AU_CHOCOLAT, quantity: 18 }]);
    await issueMonthly(entityId);
    const invoice = await monthlyInvoiceOf(customer.companyId);
    await provesAtTheByte("monthly-direct-debit-several-notes", invoice.id);
  });

  it("un remplacement d'article", async () => {
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Hôtel du Col");
    const origin = await bonHandedOverAtCounter(customer, 5, [{ sku: CROISSANT, quantity: 5 }]);
    await substituteTwoCroissants(origin, new Date(beforeClosure(4).getTime() + DAY_MS / 2));
    await issueMonthly(entityId);
    const invoice = await monthlyInvoiceOf(customer.companyId);
    expect(JSON.stringify(invoice.lines)).toContain("substitution");
    await provesAtTheByte("substitution", invoice.id);
  });

  it("une livraison offerte sans libellé", async () => {
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Chalet des Neiges");
    const delivery = await francoDelivery(customer);
    await servedBon(customer, 3, [{ sku: CROISSANT, quantity: 30 }], delivery);
    await issueMonthly(entityId);
    const invoice = await monthlyInvoiceOf(customer.companyId);
    await provesAtTheByte("free-delivery-without-label", invoice.id);
  });

  it("remise de prix et remise de panier ventilée", async () => {
    await painAuChocolatAtTwentyPercent();
    await priceAndBasketDiscounts();
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Brasserie des Remises");
    await servedBon(customer, 3, [
      { sku: CROISSANT, quantity: 7 },
      { sku: PAIN_AU_CHOCOLAT, quantity: 5 },
    ]);
    await issueMonthly(entityId);
    const invoice = await monthlyInvoiceOf(customer.companyId);
    expect(JSON.stringify(invoice.lines)).toContain("priceDiscount");
    await provesAtTheByte("price-and-basket-discounts", invoice.id);
  });

  it("la correspondance des bons sur deux pages", async () => {
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Restaurant des Pistes");
    await staff()
      .put(`/admin/companies/${customer.companyId}/external-order-number`)
      .send({ own: true, sitesInherit: false, siteOverrides: [] })
      .expect(204);
    for (let index = 0; index < MANY_BONS; index += 1) {
      const bon = await servedBon(customer, 2 + (index % 20), [
        { sku: CROISSANT, quantity: 10 + index },
      ]);
      const group = Math.floor(index / BONS_PER_REFERENCE) + 1;
      await staff()
        .put(`/admin/orders/${bon.id}/external-order-number`)
        .send({ externalOrderNumber: `PO-${String(group).padStart(4, "0")}` })
        .expect(204);
    }
    await issueMonthly(entityId);
    const invoice = await monthlyInvoiceOf(customer.companyId);
    await provesAtTheByte("notes-over-two-pages", invoice.id);
  });

  it("une facture carte acquittée", async () => {
    await entity();
    const customer = await accountCustomer("Café de la Gare");
    await paidCardOrder(customer, beforeClosure(3));
    const invoice = await monthlyInvoiceOf(customer.companyId);
    await provesAtTheByte("card-paid", invoice.id);
  });

  it("un avoir", async () => {
    await entity();
    const customer = await accountCustomer("Épicerie du Lac");
    const order = await paidCardOrder(customer, beforeClosure(3));
    await partialRefund(order, 400);
    const note = await ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: customer.companyId, type: "381" },
    });
    await provesAtTheByte("credit-note", note.id);
  });

  it("payeur public avec engagement budgétaire, au virement", async () => {
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Caserne des Alpes");
    await publicPayer(customer.companyId);
    await transferSinceMonthStart(entityId, customer.companyId);
    await servedBon(customer, 3, [{ sku: CROISSANT, quantity: 40 }], {
      budgetCommitment: { number: "1300012345", serviceCode: "" },
    });
    await issueMonthly(entityId);
    const invoice = await monthlyInvoiceOf(customer.companyId);
    await provesAtTheByte("public-payer-commitment-transfer", invoice.id);
  });
});
