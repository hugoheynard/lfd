import type { PrismaService } from "../../../../platform/database/prisma.service.js";
import { columnsOfDiscount } from "../../promo/domain/promo-discount.js";
import { PromoCodeUsedUpError } from "../../promo/domain/promo-errors.js";
import type { PromoUse } from "../domain/promo-use.js";
import { SeatHoldAlreadyReleasedError } from "../domain/selection-errors.js";
import type { SelectionSnapshot } from "../domain/selection.js";

/**
 * **L'utilisation d'un code, écrite avec sa sélection** (`plan-e4.md`, § 5.6) :
 * le dernier verrou de l'ordre unique (`plan-e5.md`, § 6.0), après les gardes.
 * Chaque transition est conditionnelle sur l'état relu, et le compteur du code
 * bouge DANS la même instruction que la ligne :
 *
 * - neuve : `used + 1` seulement si `max_uses` n'est pas atteint — la ligne ne
 *   naît que si le compteur a monté, comme une place ;
 * - rendue (`held | paying → released`) : `used - 1` seulement si la ligne a
 *   réellement changé d'état, donc une seule fois ;
 * - reprise par un paiement tardif (`released → converted`) : `used + 1` s'il
 *   reste de la place, sinon `overused + 1` — le client a payé ce prix, le
 *   dépassement est compté ;
 * - les autres (`held ↔ paying`, `paying → converted`) ne touchent pas le compteur.
 */
export async function savePromoUse(
  prisma: PrismaService,
  selection: SelectionSnapshot,
): Promise<void> {
  const use = selection.promo;
  if (use === null) {
    return;
  }
  const stored = await prisma.folieEventPromoUse.findUnique({
    where: { selectionId: selection.id },
    select: { state: true },
  });
  if (stored === null) {
    return takeUse(prisma, selection, use);
  }
  if (stored.state === use.state) {
    return;
  }
  const changed = await moveUse(prisma, use, stored.state);
  if (changed !== 1) {
    throw new SeatHoldAlreadyReleasedError();
  }
}

/** @throws {PromoCodeUsedUpError} le code a servi autant de fois que prévu, ou vient d'être archivé. */
async function takeUse(
  prisma: PrismaService,
  selection: SelectionSnapshot,
  use: PromoUse,
): Promise<void> {
  const { percentOff, amountOffCents } = columnsOfDiscount(use.discount);
  const inserted = await prisma.$executeRaw`
    WITH "taken" AS (
      UPDATE "folie_event"."promo_code" SET "used" = "used" + 1
      WHERE "id" = ${use.promoCodeId}
        AND "event_id" = ${selection.eventId}
        AND "legal_entity_id" = ${selection.legalEntityId}
        AND "archived_at" IS NULL
        AND ("max_uses" IS NULL OR "used" < "max_uses")
      RETURNING "id"
    )
    INSERT INTO "folie_event"."promo_use"
      ("id", "selection_id", "promo_code_id", "legal_entity_id", "event_id", "code",
       "percent_off", "amount_off_cents", "ticket_type_ids", "state", "taken_at", "released_at")
    SELECT ${use.id}, ${selection.id}, "taken"."id", ${selection.legalEntityId}, ${selection.eventId},
      ${use.code}, ${percentOff}::integer, ${amountOffCents}::integer, ${[...use.ticketTypeIds]}::text[],
      ${use.state}, ${use.takenAt}, ${use.releasedAt}
    FROM "taken"`;
  if (inserted !== 1) {
    throw new PromoCodeUsedUpError();
  }
}

function moveUse(prisma: PrismaService, use: PromoUse, before: string): Promise<number> {
  if (use.state === "released") {
    return prisma.$executeRaw`
      WITH "released" AS (
        UPDATE "folie_event"."promo_use" SET "state" = 'released', "released_at" = ${use.releasedAt}
        WHERE "id" = ${use.id} AND "state" = ${before}
        RETURNING "promo_code_id"
      )
      UPDATE "folie_event"."promo_code" SET "used" = "used" - 1
      WHERE "id" IN (SELECT "promo_code_id" FROM "released")`;
  }
  if (before === "released") {
    return prisma.$executeRaw`
      WITH "retaken" AS (
        UPDATE "folie_event"."promo_use" SET "state" = ${use.state}, "released_at" = NULL
        WHERE "id" = ${use.id} AND "state" = 'released'
        RETURNING "promo_code_id"
      )
      UPDATE "folie_event"."promo_code" SET
        "used" = CASE WHEN "max_uses" IS NULL OR "used" < "max_uses" THEN "used" + 1 ELSE "used" END,
        "overused" = CASE WHEN "max_uses" IS NULL OR "used" < "max_uses" THEN "overused" ELSE "overused" + 1 END
      WHERE "id" IN (SELECT "promo_code_id" FROM "retaken")`;
  }
  return prisma.folieEventPromoUse
    .updateMany({
      where: { id: use.id, state: before },
      data: { state: use.state, releasedAt: use.releasedAt },
    })
    .then(({ count }) => count);
}
