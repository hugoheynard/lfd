import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";
import { invoicedWorld } from "./seeds.js";

const HTTP = "lafoliecoffee/accounting/http";

/**
 * Le récap des factures : les deux gestes inscrits au registre — un
 * téléchargement journalisé, une déclaration de règlement. Le rejeu de même
 * clé n'inscrit pas une seconde ligne.
 */
export const INVOICE_RECAP_SCENARIOS: ScenarioSet = {
  [routeKey(`${HTTP}/admin-issued-invoices.controller.ts`, "recordDownloads")]: async (world) => {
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

  [routeKey(`${HTTP}/admin-issued-invoices.controller.ts`, "declarePayment")]: async (world) => {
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
};
