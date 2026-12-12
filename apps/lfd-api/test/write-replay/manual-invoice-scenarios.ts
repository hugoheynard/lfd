import { addBillingAddress, createCompany } from "../factories.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";
import { completeEntity, today } from "./seeds.js";

/**
 * La facture libre (`plan-facture-libre.md`, L4) : rejouée avec la même
 * intention, l'émission rend la même facture — une seule pièce, un seul
 * numéro, un seul fait.
 */
export const MANUAL_INVOICE_SCENARIOS: ScenarioSet = {
  [routeKey(
    "lafoliecoffee/accounting/manual-invoicing/http/admin-manual-invoices.controller.ts",
    "issue",
  )]: async (world) => {
    const entityId = await completeEntity(world.ctx);
    const company = await createCompany(world.ctx.prisma, { raisonSociale: "Boulangerie du Port" });
    await addBillingAddress(world.ctx.prisma, company.id);
    await world.ctx.prisma.company.update({
      where: { id: company.id },
      data: { vatNumber: "FR40303265045" },
    });
    return {
      sub: STAFF,
      path: "/admin/accounting/manual-invoices",
      body: {
        legalEntityId: entityId,
        activityId: "btob-sales-pf",
        buyer: { kind: "company", companyId: company.id },
        deliveredOn: today(world),
        payment: { choice: "transfer" },
        entries: [
          {
            kind: "line",
            line: {
              label: "Coffret",
              quantityThousandths: 1_000,
              unitPriceMillicents: 1_000_000,
              vatRate: 20,
            },
          },
        ],
      },
    };
  },
};
