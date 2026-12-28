import type { Prisma } from "../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import {
  columnsOfDiscount,
  promoDiscountOf,
  type PromoDiscount,
} from "../domain/promo-discount.js";
import type { PromoCodeSnapshot } from "../domain/promo-code.js";

type PromoCodeRow = Prisma.FolieEventPromoCodeGetPayload<Record<string, never>>;

function discountOf(row: PromoCodeRow): PromoDiscount {
  try {
    return promoDiscountOf(row.percentOff, row.amountOffCents);
  } catch {
    throw new CorruptedRecordError("folie_event.promo_code.discount");
  }
}

export function toPromoCodeSnapshot(row: PromoCodeRow): PromoCodeSnapshot {
  return {
    id: row.id,
    legalEntityId: row.legalEntityId,
    eventId: row.eventId,
    code: row.code,
    discount: discountOf(row),
    ticketTypeIds: row.ticketTypeIds,
    maxUses: row.maxUses,
    used: row.used,
    overused: row.overused,
    validFrom: row.validFrom,
    validUntil: row.validUntil,
    createdAt: row.createdAt,
    createdBy: row.createdBy,
    archivedAt: row.archivedAt,
    archivedBy: row.archivedBy,
  };
}

/** Les réglages d'un code ; jamais `used` ni `overused`, que les utilisations tiennent. */
export function promoCodeSettings(code: PromoCodeSnapshot) {
  return {
    ...columnsOfDiscount(code.discount),
    ticketTypeIds: [...code.ticketTypeIds],
    maxUses: code.maxUses,
    validFrom: code.validFrom,
    validUntil: code.validUntil,
    archivedAt: code.archivedAt,
    archivedBy: code.archivedBy,
  } satisfies Prisma.FolieEventPromoCodeUpdateInput;
}
