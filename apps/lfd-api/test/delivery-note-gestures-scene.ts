/**
 * La scène des e2e du **geste commercial porté par le bon**
 * (`documentation/comptabilite/facturation/plan-geste-sur-le-bon.md`) : les
 * gestes semés sur un bon remis par l'agrégat et ses écritures, et la facture
 * du mois émise par la lecture et le calcul mêmes de la facture.
 *
 * La scène passe par `DeliveredCorrection.record`, son dépôt, le juge et les
 * écritures du livré corrigé — jamais par un INSERT : les suites du papier et de
 * la facture n'ont pas à rejouer la revue (`delivered-review-gesture.e2e-spec.ts`).
 */
import { compareExact, fromCents, roundToCents } from "@lfd/money";

import {
  BUYER,
  issueInput,
  SELLER,
  SELLER_FACTS,
} from "../src/invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { renderFacturXml } from "../src/invoicing/documents/domain/services/facturx-xml.js";
import { guarded } from "../src/lafoliecoffee/accounting/domain/services/__tests__/guarded-fixtures.js";
import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import { invoiceFromDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-from-dossier.js";
import { DeliveredCorrectionJudge } from "../src/lafoliecoffee/delivery-notes/application/services/delivered-correction-judge.js";
import { DeliveredCorrectionWriting } from "../src/lafoliecoffee/delivery-notes/application/services/delivered-correction-writing.js";
import { DeliveredCorrection } from "../src/lafoliecoffee/delivery-notes/domain/entities/delivered-correction.js";
import { DeliveredCorrectionRepository } from "../src/lafoliecoffee/delivery-notes/domain/ports/delivered-correction.repository.js";
import { OrdersToReconcileDeliveryNotes } from "../src/lafoliecoffee/orders/domain/ports/order-progress-for-delivery-note.js";
import type { DepartingGesture } from "../src/lafoliecoffee/orders/domain/value-objects/departing-gesture.js";
import {
  applyOneOffGesture,
  type OneOffGesture,
} from "../src/lafoliecoffee/pricing/domain/one-off-gesture.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { IdGenerator } from "../src/platform/id/id-generator.js";
import { CROISSANT, noteOf } from "./delivered-correction-scene.js";
import { supplementStateOf } from "./delivered-supplement-scene.js";
import { E2E_STAFF_ID, type E2eContext } from "./e2e-harness.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Un geste à semer : le prix se fige ici, par la fonction du prix. */
export interface GestureSeed {
  readonly quantity: number;
  readonly gesture: OneOffGesture;
  /** Absent : le croissant. */
  readonly sku?: string;
}

export const OFFERED: OneOffGesture = { mode: "offered" };
export const HALF: OneOffGesture = { mode: "percent", value: 5_000 };

/** Les gestes d'une commande, au prix de SES lignes, dans l'ordre des rangs. */
async function gesturesOf(
  ctx: E2eContext,
  orderId: string,
  seeds: readonly GestureSeed[],
): Promise<DepartingGesture[]> {
  const lines = await ctx.prisma.orderLine.findMany({ where: { orderId } });
  return seeds.map(({ quantity, gesture, sku = CROISSANT }, index) => {
    const chain = lines.find((line) => line.sku === sku)?.unitPriceMillicents ?? 0;
    const priced = applyOneOffGesture(gesture, fromCents(chain), null, chain);
    if (compareExact(priced, fromCents(chain)) >= 0) {
      throw new Error("Le geste semé ne baisse pas le prix.");
    }
    return {
      rank: index + 1,
      sku,
      quantity,
      mode: gesture.mode,
      value: gesture.mode === "offered" ? null : gesture.value,
      reasonCode: "damaged_goods",
      reasonNote: "",
      chainUnitMillicents: chain,
      unitPriceMillicents: roundToCents(priced),
    };
  });
}

/** Le bon remis de la commande porte ces gestes : correction, bon, parts, solde, en une unité. */
export async function seedNoteGestures(
  ctx: E2eContext,
  orderId: string,
  seeds: readonly GestureSeed[],
): Promise<void> {
  const gestures = await gesturesOf(ctx, orderId, seeds);
  const service = { strict: false } as const;
  const corrections = ctx.app.get(DeliveredCorrectionRepository, service);
  const judge = ctx.app.get(DeliveredCorrectionJudge, service);
  const ids = ctx.app.get(IdGenerator, service);
  await ctx.app.get(UnitOfWork, service).run(async () => {
    const order = await ctx.app
      .get(OrdersToReconcileDeliveryNotes, service)
      .lockProgressOf(orderId);
    if (order === null) {
      throw new Error("Commande introuvable.");
    }
    const note = await judge.examine(order);
    const departing = order.lines.map(({ sku, quantity }) => ({ sku, quantity }));
    const request = {
      reasonCode: "other",
      reason: "Autre — geste commercial",
      staffUserId: E2E_STAFF_ID,
      proposalId: `prop_${ids.next()}`,
    };
    const live = await corrections.liveOf(orderId);
    const correction = DeliveredCorrection.record(
      {
        id: ids.next(),
        orderId,
        departing,
        gestures,
        reasonCode: request.reasonCode,
        reason: request.reason,
        recordedByStaffId: request.staffUserId,
        recordedAt: new Date(),
        proposalId: request.proposalId,
      },
      live,
    );
    await corrections.save(correction, live);
    const judged = await judge.judgeOn(order, note, departing);
    await ctx.app
      .get(DeliveredCorrectionWriting, service)
      .apply(judged, { id: correction.id, replaced: live !== null }, request);
  });
  await ctx.drain();
}

/** Les lignes du bon, telles que la base les garde : quantité, prix, montant, geste, options. */
export async function noteLinesOf(ctx: E2eContext, orderId: string) {
  return (await noteOf(ctx, orderId)).lines.map((line) => ({
    sku: line.sku,
    quantity: line.quantity,
    unitPriceMillicents: line.unitPriceMillicents,
    lineTotalCents: line.lineTotalCents,
    gesture: line.gesture,
    options: line.options,
  }));
}

/** La facture du mois de ces commandes, et son Factur-X, par le chemin de l'émission. */
export async function emittedInvoiceOf(
  ctx: E2eContext,
  originId: string,
  orderIds: readonly string[],
) {
  const settled = await supplementStateOf(ctx, originId);
  const day = new Date(`${settled.settledOn?.toISOString().slice(0, 10) ?? ""}T00:00:00.000Z`);
  const billable = (
    await ctx.app
      .get(MonthlyInvoicingReader, { strict: false })
      .uninvoicedOrders(new Date(day.getTime() - DAY_MS), new Date(day.getTime() + DAY_MS))
  ).filter((order) => orderIds.includes(order.orderId));
  expect(billable).toHaveLength(orderIds.length);
  const dossier = simulateInvoiceDossier(billable.map((order) => order.frozen));
  const {
    lines: _lines,
    vat: _vat,
    ...issue
  } = issueInput({
    seller: {
      ...SELLER,
      vatNumber: SELLER_FACTS.vatNumber,
      addressLines: ["Route de la Balme", "73000 Chambéry", "FR"],
    },
    buyer: BUYER,
    vat: dossier.invoice.vat,
  });
  const invoice = invoiceFromDossier({
    ...issue,
    orders: guarded(issue.orders),
    computed: dossier.invoice,
  });
  return { dossier, invoice, xml: renderFacturXml(invoice) };
}
