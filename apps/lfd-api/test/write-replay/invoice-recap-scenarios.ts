import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";
import { invoicedWorld } from "./seeds.js";

/**
 * Le récap des factures : les deux gestes inscrits au registre — un
 * téléchargement journalisé, une déclaration de règlement. Le rejeu de même
 * clé n'inscrit pas une seconde ligne.
 */
export const INVOICE_RECAP_SCENARIOS: ScenarioSet = {
  [routeKey("invoicing/invoice/http/admin-issued-pieces.controller.ts", "recordDownloads")]: async (
    world,
  ) => {
    const { payerId } = await invoicedWorld(world);
    const invoice = await world.ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: payerId },
    });
    return {
      sub: STAFF,
      path: "/admin/accounting/invoice-downloads",
      body: { invoiceIds: [invoice.id] },
    };
  },

  [routeKey("invoicing/invoice/http/admin-issued-pieces.controller.ts", "declarePayment")]: async (
    world,
  ) => {
    const { payerId } = await invoicedWorld(world);
    const invoice = await world.ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: payerId },
    });
    return {
      sub: STAFF,
      path: `/admin/accounting/invoices/${invoice.id}/payment-declarations`,
      body: { state: "unpaid" },
    };
  },

  // Rejoué, le code n'est ni réécrit ni refusé comme « déjà figé ».
  [routeKey("lafoliecoffee/accounting/http/admin-ledger-accounts.controller.ts", "assign")]: async (
    world,
  ) => {
    const { payerId } = await invoicedWorld(world);
    return {
      sub: STAFF,
      path: "/admin/accounting/ledger-accounts",
      body: { accounts: [{ payerCompanyId: payerId, code: "CREJEU" }] },
    };
  },

  // Rejoué, un second fichier n'est pas généré, et le premier n'est pas refusé.
  [routeKey("lafoliecoffee/accounting/http/admin-ledger-export.controller.ts", "generate")]: async (
    world,
  ) => {
    const { entityId, payerId } = await invoicedWorld(world);
    await world.ctx
      .asSub(STAFF)
      .post("/admin/accounting/ledger-accounts")
      .set(INTENT_KEY, freshIntent())
      .send({ accounts: [{ payerCompanyId: payerId, code: "CREJEU" }] })
      .expect(204);
    const invoice = await world.ctx.prisma.invoice.findFirstOrThrow({
      where: { payerCompanyId: payerId },
    });
    return {
      sub: STAFF,
      path: "/admin/accounting/ledger-exports",
      body: { legalEntityId: entityId, upTo: invoice.number },
    };
  },
};
