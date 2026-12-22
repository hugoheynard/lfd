/**
 * **La scène des ventes aux particuliers** : la société et son premier fichier
 * d'export, des étiquettes à trois taux, une commande de particulier passée,
 * encaissée et remise par les vrais chemins, et ce que la base en retient.
 */
import type { RetailSalesStateView } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { htMillicentsOf } from "@lfd/pim-contracts";
import { CommandBus } from "@nestjs/cqrs";

import { LedgerExport } from "../src/lafoliecoffee/accounting/domain/entities/ledger-export.js";
import { LedgerExportRepository } from "../src/lafoliecoffee/accounting/domain/ports/ledger-exports.js";
import { MarkOrderFulfilledCommand } from "../src/lafoliecoffee/orders/application/commands/mark-order-fulfilled.command.js";
import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import type { CardRefundStatus } from "../src/payment/card/domain/ports/card-provider-types.js";
import { Prisma } from "../src/platform/database/client/client.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { cardPaid, recordCardEvent } from "./card-payments.js";
import { daysAgo, E2E_STAFF_ID, jsonBody, type E2eContext } from "./e2e-harness.js";
import { createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite, placeOrder, type OrderSeed, type PlacedTestOrder } from "./order-factory.js";
import { STAFF } from "./production-day-fixture.js";
import { invoicingEntity } from "./shortfall-card-refund-invoicing.js";
import { relayAll } from "./shortfall-card-refund-scene.js";

export const BREAD = "VIE-001-1";
export const PASTRY = "VIE-002-1";
export const JUICE = "VIE-003-1";
const LABELS = [
  [BREAD, 2_100, 5.5],
  [PASTRY, 337, 10],
  [JUICE, 499, 20],
] as const;

/** Le jour courant à Paris : la première date de départ admise. */
export function today(): string {
  return instantToLocal(new Date()).day;
}

const staff = (ctx: E2eContext): ReturnType<E2eContext["asSub"]> => ctx.asSub(STAFF);

/** Trois étiquettes TTC à trois taux ; le HT en dérive, comme au référentiel. */
export async function threeRateLabels(ctx: E2eContext): Promise<void> {
  for (const [sku, ttcCents, rate] of LABELS) {
    const htMillicents = htMillicentsOf(ttcCents, rate);
    if (htMillicents === null) {
      throw new TypeError("Étiquette sans hors taxe.");
    }
    await ctx.prisma.catalogItem.update({
      where: { sku },
      data: {
        publicTtcCents: ttcCents,
        vatRatePercent: rate,
        publicByContext: { takeaway: { vatRatePercent: rate, htMillicents } },
      },
    });
    await ctx.prisma.catalogPriceHistory.updateMany({
      where: { productSku: sku.replace(/-\d+$/, "") },
      data: { vatRatePercent: rate },
    });
  }
  ctx.app.get(PricingMaterialsCache).invalidate();
}

/** La société en service ; son premier fichier d'export, sauf mention contraire. */
export async function sellingEntity(ctx: E2eContext, exported = true): Promise<string> {
  await invoicingEntity(ctx);
  const { id } = await ctx.prisma.legalEntity.findFirstOrThrow({ select: { id: true } });
  if (exported) {
    await ctx.app.get(UnitOfWork).run(() =>
      ctx.app.get(LedgerExportRepository).save(
        LedgerExport.generate({
          id: "export_1",
          year: new Date().getFullYear(),
          rank: 1,
          legalEntityId: id,
          entityName: "La Folie Douce",
          createdAt: new Date(daysAgo(1)),
          createdByStaffId: E2E_STAFF_ID,
          pieces: [{ invoiceId: "inv_1", number: "FA-1", signedTtcCents: 100 }],
          retailEntries: [],
          csv: "VE3",
        }),
      ),
    );
  }
  return id;
}

export function setStart(ctx: E2eContext, entityId: string, startsOn: string | null) {
  return staff(ctx)
    .put(`/admin/accounting/legal-entities/${entityId}/retail-sales-start`)
    .set(INTENT_KEY, freshIntent())
    .send({ startsOn });
}

export async function stateOf(ctx: E2eContext): Promise<RetailSalesStateView> {
  return jsonBody<RetailSalesStateView>(
    await staff(ctx).get("/admin/accounting/retail-sales").expect(200),
  );
}

export function retry(ctx: E2eContext, orderId: string) {
  return staff(ctx)
    .post(`/admin/accounting/retail-sales/${orderId}/retry`)
    .set(INTENT_KEY, freshIntent());
}

/** « Enregistrer la vente passée ». */
export function recordPast(ctx: E2eContext, orderId: string, key = freshIntent()) {
  return staff(ctx)
    .post(`/admin/accounting/retail-sales/${orderId}/record-past`)
    .set(INTENT_KEY, key);
}

/**
 * Ramène une commande à ce qu'en portait une d'avant le 2026-10-27 : `line_ht`,
 * sans aucun montant TTC figé, ni sur elle, ni sur ses lignes, ni sur ses bons.
 * Aucun chemin n'en crée plus : elle s'écrit donc ici.
 */
export async function withoutTtcDetail(ctx: E2eContext, orderId: string): Promise<void> {
  const untaxed = {
    vatMethod: "line_ht",
    discountTtcCents: null,
    voucherTtcCents: null,
    deliveryFeeTtcCents: null,
    ttcByRate: Prisma.DbNull,
  };
  const lines = { unitPriceTtcCents: null, lineTotalTtcCents: null };
  await ctx.prisma.order.update({ where: { id: orderId }, data: untaxed });
  await ctx.prisma.orderLine.updateMany({ where: { orderId }, data: lines });
  await ctx.prisma.deliveryNote.updateMany({ where: { orderId }, data: untaxed });
  await ctx.prisma.deliveryNoteLine.updateMany({ where: { note: { orderId } }, data: lines });
}

let buyers = 0;

/** Un particulier passe commande ; un pain à 21,00 € sauf mention contraire. */
export async function retailOrder(
  ctx: E2eContext,
  over: Partial<OrderSeed> = {},
): Promise<PlacedTestOrder> {
  buyers += 1;
  const buyerUserId =
    over.buyerUserId ??
    (await createUser(ctx.prisma, { auth0Sub: `auth0|retail-${String(buyers)}` })).id;
  return placeOrder(ctx, {
    companyId: null,
    lines: [{ sku: BREAD, quantity: 1 }],
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    ...over,
    buyerUserId,
  });
}

export async function pay(ctx: E2eContext, order: PlacedTestOrder): Promise<void> {
  if (order.paymentIntentId === null) {
    throw new TypeError("Une commande de particulier par carte porte son intention.");
  }
  await cardPaid(ctx, order.paymentIntentId);
  await relayAll(ctx);
}

/** Remise maintenant, ou à l'instant dit. */
export async function deliver(
  ctx: E2eContext,
  order: Pick<PlacedTestOrder, "orderNumber">,
  at = new Date(),
): Promise<void> {
  await ctx.app
    .get(CommandBus)
    .execute(new MarkOrderFulfilledCommand(order.orderNumber, E2E_STAFF_ID, at, "scan"));
  await relayAll(ctx);
}

/** Un remboursement fait au tableau de bord du prestataire, sans demande de chez nous. */
export async function dashboardRefund(
  ctx: E2eContext,
  order: PlacedTestOrder,
  refundId: string,
  amountCents: number,
  status: CardRefundStatus = "succeeded",
): Promise<void> {
  await recordCardEvent(ctx, (eventId) => ({
    kind: "refund",
    eventId,
    eventType: "refund.updated",
    providerRef: order.paymentIntentId ?? "",
    refundId,
    amountCents,
    currency: "eur",
    status,
    createdAt: new Date(daysAgo(0)),
  }));
  await relayAll(ctx);
}

export function saleOf(ctx: E2eContext, orderId: string) {
  return ctx.prisma.retailSale.findUnique({
    where: { orderId },
    include: { movements: { orderBy: [{ recordedAt: "asc" }, { id: "asc" }] } },
  });
}

/** Le solde de la commande, tel que la base le porte. */
export function billingOf(ctx: E2eContext, orderId: string) {
  return ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { totalCents: true, billableTotalCents: true, billableVatCents: true, ttcByRate: true },
  });
}
