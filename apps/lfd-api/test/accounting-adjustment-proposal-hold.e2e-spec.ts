/**
 * E2E — **une proposition en attente retient la facture** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai serveur prouve : une annulation constatée proposée sur
 * un bon, puis le bon retiré au comptoir avant qu'on la valide — la facture
 * du mois ne part pas (`adjustment_pending`, qui nomme le bon), la vue par
 * clôture la dit retenue et le bon porte l'écart `proposal_pending` ; la
 * proposition retirée, « Émettre » la fait partir. Le réglage du pointage est
 * absent : seule la proposition retient. Aucune date absolue : le mois est le
 * précédent du jour du test, l'horloge celle de la scène.
 */
import { type CreatedIdResponse, type ObservedCancellationPreviewView } from "@lfd/contracts";
import {
  type MonthlyInvoiceReportView,
  type PointageClosurePayerView,
} from "@lfd/backoffice-contracts";

import {
  closesAt,
  ctx,
  DAY_MS,
  invoicedPayer,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { handOver } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { placeServedOrder, type ServedOrder } from "./served-order.js";

useCollectionReturnScene();

const BASE = "/admin/accounting/adjustments";
const MONTHLY = "/admin/accounting/monthly-invoices";

/** Un bon de ce payeur, servi `daysBefore` jours avant la clôture, pas encore retiré. */
async function placedFor(companyId: string, daysBefore: number): Promise<ServedOrder> {
  const owner = await ctx.prisma.membership.findFirstOrThrow({
    where: { companyId },
    select: { userId: true },
  });
  const servedAt = new Date(closesAt.getTime() - daysBefore * DAY_MS);
  return placeServedOrder(ctx, { buyerUserId: owner.userId, companyId, servedAt });
}

async function propose(orderId: string): Promise<string> {
  const preview = jsonBody<ObservedCancellationPreviewView>(
    await staff()
      .get(`${BASE}/orders/${orderId}/observed-cancellation/preview`)
      .query({ cause: "not_delivered_by_us" })
      .expect(200),
  );
  if (preview.kind !== "closable") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  const response = await staff()
    .post(`${BASE}/orders/${orderId}/observed-cancellation/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({ cause: "not_delivered_by_us", seen: preview.seen })
    .expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

async function issue(entityId: string): Promise<MonthlyInvoiceReportView> {
  return jsonBody<MonthlyInvoiceReportView>(
    await staff()
      .post(MONTHLY)
      .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
      .expect(200),
  );
}

describe("une proposition en attente retient la facture", () => {
  it("🔴 retenue tant que la proposition vit ; retirée, « Émettre » la fait partir", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    const order = await placedFor(payerId, 4);
    const proposalId = await propose(order.id);
    // Retiré au comptoir avant que quelqu'un ne valide : le bon entre dans la facture.
    await handOver(ctx.prisma, { ...order, createdAt: new Date(closesAt.getTime() - 4 * DAY_MS) });

    const retained = await issue(entityId);

    expect(retained.issued).toEqual([]);
    expect(retained.blocked.map((blocked) => blocked.payerCompanyId)).toEqual([payerId]);
    expect(retained.blocked[0]?.message).toContain(
      `1 bon(s) attendent la validation d'un rattrapage : ${order.orderNumber} (proposé le`,
    );
    expect(await ctx.prisma.invoice.count()).toBe(0);
    const detail = jsonBody<PointageClosurePayerView>(
      await staff()
        .get(`${BASE}/closures/${closesAt.toISOString()}/companies/${payerId}?entityId=${entityId}`)
        .expect(200),
    );
    expect(detail.groups[0]?.orderBlockers).toContain("adjustment_pending");
    const held = detail.groups[0]?.orders.find((row) => row.orderNumber === order.orderNumber);
    expect(held?.gaps).toContain("proposal_pending");

    await staff()
      .post(`${BASE}/proposals/${proposalId}/withdrawal`)
      .set(INTENT_KEY, freshIntent())
      .expect(204);
    const resumed = await issue(entityId);

    expect(resumed.blocked).toEqual([]);
    expect(resumed.issued.map((issued) => issued.payerCompanyId)).toEqual([payerId]);
  });
});
