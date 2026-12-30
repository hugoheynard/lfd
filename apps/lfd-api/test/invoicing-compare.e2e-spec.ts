/**
 * E2E — **le jeu de factures de la comparaison** (plan
 * `documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 8).
 *
 * Chaque cas émet une pièce par le vrai chemin (routes, commandes, faits
 * durables), relit son PDF par la route du staff et, quand
 * `pnpm tool invoicing:compare <ref>` la lance, l'écrit dans le dossier que
 * `test/setup-env.ts` lui donne (`INVOICING_COMPARE_OUT`). L'outil compare
 * ensuite ces PDF à l'octet entre deux commits : rien ne doit changer pour un
 * client quand la facture sort de l'application.
 *
 * 🔴 Cette spec est FIGÉE : un lot qui la modifie recommence la comparaison
 * depuis son propre commit, et le dit dans son message. Le nom d'un cas est le
 * nom de son fichier ; il ne se renomme pas.
 *
 * Aucune date absolue : le mois facturé est le précédent du jour du test.
 */
import {
  bonHandedOverAtCounter,
  CROISSANT,
  BAGUETTE,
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
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";

useInvoicingCompareScene();

/** Assez de bons pour que leur correspondance passe sur une seconde page. */
const MANY_BONS = 48;
/** Des références du client partagées par quatre bons : un groupe, un sous-total. */
const BONS_PER_REFERENCE = 4;

/** Un client au compte sous mandat actif chez l'entité. */
async function mandatedCustomer(entityId: string, name: string) {
  const customer = await accountCustomer(name);
  await activeMandate(entityId, customer.companyId);
  return customer;
}

/** Le pain au chocolat à 20 % : une remise de panier se ventile alors sur deux taux. */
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

describe("le jeu de la comparaison des factures (§ 9.1)", () => {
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
    expect(await ctx.prisma.invoiceOrder.count({ where: { invoiceId: invoice.id } })).toBe(3);
    await keepPdf("monthly-direct-debit-several-notes", invoice.id);
  });

  it("un remplacement d'article", async () => {
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Hôtel du Col");
    const origin = await bonHandedOverAtCounter(customer, 5, [{ sku: CROISSANT, quantity: 5 }]);
    await substituteTwoCroissants(origin, new Date(beforeClosure(4).getTime() + DAY_MS / 2));

    await issueMonthly(entityId);

    const invoice = await monthlyInvoiceOf(customer.companyId);
    expect(JSON.stringify(invoice.lines)).toMatch(/"substitution"|"printedGroupMention"/);
    await keepPdf("substitution", invoice.id);
  });

  it("une livraison offerte sans libellé", async () => {
    const entityId = await entity();
    const customer = await mandatedCustomer(entityId, "Chalet des Neiges");
    const delivery = await francoDelivery(customer);
    await servedBon(customer, 3, [{ sku: CROISSANT, quantity: 30 }], delivery);

    await issueMonthly(entityId);

    const invoice = await monthlyInvoiceOf(customer.companyId);
    const [cited] = await ctx.prisma.invoiceOrder.findMany({ where: { invoiceId: invoice.id } });
    expect(cited?.freeDelivery).toEqual({ waivedCents: 900, waivedTtcCents: null });
    await keepPdf("free-delivery-without-label", invoice.id);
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
    expect(JSON.stringify(invoice.lines)).toMatch(/"priceDiscount"|"allowanceReasons"/);
    expect(JSON.stringify(invoice.vatBreakdown)).toMatch(/"allowances":\[\{/u);
    await keepPdf("price-and-basket-discounts", invoice.id);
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
    expect(await ctx.prisma.invoiceOrder.count({ where: { invoiceId: invoice.id } })).toBe(
      MANY_BONS,
    );
    const pdf = await keepPdf("notes-over-two-pages", invoice.id);
    // La facture, les commandes et leur suite, la correspondance et la sienne,
    // puis les coordonnées bancaires, en annexe de toute facture.
    expect(pdf.toString("latin1")).toMatch(/\/Count 6\b/u);
  });

  it("une facture carte acquittée", async () => {
    await entity();
    const customer = await accountCustomer("Café de la Gare");
    await paidCardOrder(customer, beforeClosure(3));

    const invoice = await monthlyInvoiceOf(customer.companyId);
    expect(invoice.prepaidCents).toBe(invoice.totalTtcCents);
    await keepPdf("card-paid", invoice.id);
  });

  it("un avoir", async () => {
    await entity();
    const customer = await accountCustomer("Épicerie du Lac");
    const order = await paidCardOrder(customer, beforeClosure(3));

    await partialRefund(order, 400);

    const note = await ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: customer.companyId, type: "381" },
    });
    expect(note.totalTtcCents).toBe(400);
    await keepPdf("credit-note", note.id);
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
    expect(invoice.dueOn).not.toBeNull();
    expect(JSON.stringify(invoice)).toContain("1300012345");
    await keepPdf("public-payer-commitment-transfer", invoice.id);
  });
});
