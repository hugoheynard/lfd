import { jsonBody } from "../e2e-harness.js";
import { addBillingAddress, createCompany } from "../factories.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ReplayWorld, type ScenarioSet } from "./scenario.js";
import { completeEntity, today } from "./seeds.js";

const CONTROLLER =
  "lafoliecoffee/accounting/manual-invoicing/http/admin-manual-invoices.controller.ts";
const ROUTE = "/admin/accounting/manual-invoices";

/** Une entité complète et un client au virement, prêts à recevoir une facture libre. */
async function issuableWorld(world: ReplayWorld): Promise<{ entityId: string; companyId: string }> {
  const entityId = await completeEntity(world.ctx);
  const company = await createCompany(world.ctx.prisma, { raisonSociale: "Boulangerie du Port" });
  await addBillingAddress(world.ctx.prisma, company.id);
  await world.ctx.prisma.company.update({
    where: { id: company.id },
    data: { vatNumber: "FR40303265045" },
  });
  return { entityId, companyId: company.id };
}

function invoiceBody(world: ReplayWorld, entityId: string, companyId: string): object {
  return {
    legalEntityId: entityId,
    activityId: "btob-sales-pf",
    buyer: { kind: "company", companyId },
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
  };
}

/**
 * La facture libre (`plan-facture-libre.md`, L4) : rejouée avec la même
 * intention, l'émission rend la même facture — une seule pièce, un seul
 * numéro, un seul fait.
 */
export const MANUAL_INVOICE_SCENARIOS: ScenarioSet = {
  [routeKey(CONTROLLER, "issue")]: async (world) => {
    const { entityId, companyId } = await issuableWorld(world);
    return { sub: STAFF, path: ROUTE, body: invoiceBody(world, entityId, companyId) };
  },

  /** Rejoué avec la même intention, l'avoir rend le même avoir : un seul 381, un seul numéro. */
  [routeKey(CONTROLLER, "credit")]: async (world) => {
    const { entityId, companyId } = await issuableWorld(world);
    const response = await world.ctx
      .asSub(STAFF)
      .post(ROUTE)
      .set(INTENT_KEY, freshIntent())
      .send(invoiceBody(world, entityId, companyId))
      .expect(201);
    const { id } = jsonBody<{ id: string }>(response);
    return {
      sub: STAFF,
      path: `${ROUTE}/${id}/credit-notes`,
      body: { amountCents: 500, reason: "Geste commercial" },
    };
  },
};
