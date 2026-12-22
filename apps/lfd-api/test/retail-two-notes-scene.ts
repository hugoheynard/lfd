import type { E2eContext } from "./e2e-harness.js";

/**
 * Coupe une commande de deux pains en deux bons remis d'un pain chacun ; rend de
 * quoi écrire l'article du second.
 *
 * Aucun geste n'ouvre plus un second envoi : une commande d'avant le reliquat en
 * porte deux. Ses bons s'écrivent donc ici.
 */
export async function splitInTwoNotes(
  ctx: E2eContext,
  orderId: string,
): Promise<() => Promise<unknown>> {
  const { lines, ...first } = await ctx.prisma.deliveryNote.findFirstOrThrow({
    where: { orderId },
    include: { lines: true },
  });
  const [line] = lines;
  if (line === undefined) {
    throw new TypeError("Le bon de la commande porte son article.");
  }
  const half = {
    subtotalCents: 1_990,
    vatCents: 110,
    totalCents: 2_100,
    vatShares: [{ rate: 5.5, amountCents: 110 }],
    ttcByRate: [{ rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 }],
  };
  const single = { quantity: 1, lineTotalCents: 1_990, lineTotalTtcCents: 2_100 };
  await ctx.prisma.deliveryNote.update({ where: { id: first.id }, data: half });
  await ctx.prisma.deliveryNoteLine.update({ where: { id: line.id }, data: single });
  await ctx.prisma.deliveryNote.create({
    data: {
      ...half,
      id: "note_2",
      orderId,
      rank: 2,
      number: `${first.number}-2`,
      status: "handed_over",
      plannedAt: first.plannedAt,
      preparedAt: first.preparedAt,
      handedOverAt: first.handedOverAt,
      receivedOn: first.receivedOn,
      serviceDay: first.receivedOn,
      discountCents: 0,
      voucherDiscountCents: 0,
      deliveryFeeCents: 0,
      lateFeeCents: 0,
      vatMethod: "exact_ht",
      discountTtcCents: 0,
      voucherTtcCents: 0,
      deliveryFeeTtcCents: 0,
    },
  });
  await ctx.prisma.$executeRaw`
    UPDATE "public"."orders" SET "ttc_by_rate" = NULL,
           "billable_vat_cents" = 220, "billable_subtotal_cents" = 3980,
           "billable_vat_shares" = '[{"rate":5.5,"amountCents":220}]'::jsonb
     WHERE "id" = ${orderId}`;
  return () =>
    ctx.prisma.deliveryNoteLine.create({
      data: {
        ...single,
        id: "note_line_2",
        noteId: "note_2",
        sku: line.sku,
        productName: line.productName,
        unitPriceMillicents: line.unitPriceMillicents,
        vatRate: line.vatRate,
        unitPriceTtcCents: line.unitPriceTtcCents,
        pickupDiscountEligible: line.pickupDiscountEligible,
      },
    });
}
