import { createHash } from "node:crypto";

import { Prisma } from "../../../../platform/database/client/client.js";
import { CorruptedRecordError, isJsonRecord } from "../../../../platform/database/json-columns.js";
import { BillingDetails, type BillingDetailsState } from "../domain/billing-details.js";
import type { RegistrationLanguage } from "../../registration/domain/registrant.js";
import { promoDiscountOf, type PromoDiscount } from "../../promo/domain/promo-discount.js";
import type { PromoUse } from "../domain/promo-use.js";
import { readTerms } from "../../terms/infrastructure/terms-columns.js";
import type { SeatHold, SeatHoldState } from "../domain/seat-hold.js";
import type {
  SelectionLatePaymentPolicy,
  SelectionSnapshot,
  SelectionState,
} from "../domain/selection.js";

const LANGUAGES: readonly RegistrationLanguage[] = ["fr", "en"];
const STATES: readonly SelectionState[] = ["open", "paying", "paid", "expired"];
const POLICIES: readonly SelectionLatePaymentPolicy[] = ["refund", "overbook"];
const HOLD_STATES: readonly SeatHoldState[] = ["held", "paying", "converted", "released"];

/** Les gardes qui tiennent des places, pour le plafond par adresse. */
export const LIVE_HOLD_STATES: readonly SeatHoldState[] = ["held", "paying"];

export const WITH_HOLDS = {
  holds: { orderBy: [{ heldAt: "asc" }, { id: "asc" }] },
  promoUse: true,
} satisfies Prisma.FolieEventSelectionInclude;

export type SelectionRow = Prisma.FolieEventSelectionGetPayload<{ include: typeof WITH_HOLDS }>;
type SeatHoldRow = SelectionRow["holds"][number];
type PromoUseRow = NonNullable<SelectionRow["promoUse"]>;

/**
 * L'empreinte d'une adresse sur une garde : SHA-256 de l'adresse rangée en
 * minuscules. Le plafond par adresse compte les gardes par elle, sans que
 * l'adresse soit recopiée en clair sur chaque garde.
 */
export function emailHashOf(email: string): string {
  return createHash("sha256").update(email, "utf8").digest("hex");
}

function known<T extends string>(values: readonly T[], value: string, column: string): T {
  const found = values.find((candidate) => candidate === value);
  if (found === undefined) {
    throw new CorruptedRecordError(`folie_event.${column}`);
  }
  return found;
}

function holdOf(row: SeatHoldRow): SeatHold {
  return {
    id: row.id,
    sessionId: row.sessionId,
    ticketTypeId: row.ticketTypeId,
    count: row.count,
    unitPriceCents: row.unitPriceCents,
    vatRatePercent: row.vatRatePercent === null ? null : row.vatRatePercent.toNumber(),
    priceRule: row.priceRule,
    floorCents: row.floorCents,
    resaleListingId: row.resaleListingId,
    state: known(HOLD_STATES, row.state, "seat_hold.state"),
    heldAt: row.heldAt,
    releasedAt: row.releasedAt,
  };
}

export function toSelectionSnapshot(row: SelectionRow): SelectionSnapshot {
  return {
    id: row.id,
    secretHash: row.secretHash,
    legalEntityId: row.legalEntityId,
    eventId: row.eventId,
    email: row.email,
    name: row.name,
    language: known(LANGUAGES, row.language, "selection.language"),
    clientIpHash: row.clientIpHash,
    state: known(STATES, row.state, "selection.state"),
    latePaymentPolicy: known(POLICIES, row.latePaymentPolicy, "selection.late_payment_policy"),
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    expiredAt: row.expiredAt,
    payingUntil: row.payingUntil,
    holds: row.holds.map(holdOf),
    promo: row.promoUse === null ? null : promoUseOf(row.promoUse),
    billing: billingOf(row.billing),
    terms: readTerms(row, "selection"),
  };
}

type BillingField = keyof BillingDetailsState;

/** La colonne `billing` relue et revalidée ; une forme inattendue est une corruption. */
function billingOf(value: unknown): BillingDetailsState | null {
  if (value === null) {
    return null;
  }
  if (!isJsonRecord(value)) {
    throw new CorruptedRecordError("folie_event.selection.billing");
  }
  const text = (field: BillingField): string | null => {
    const entry = value[field];
    if (entry === null || typeof entry === "string") {
      return entry;
    }
    throw new CorruptedRecordError("folie_event.selection.billing");
  };
  try {
    return BillingDetails.of({
      line1: text("line1") ?? "",
      line2: text("line2"),
      postalCode: text("postalCode") ?? "",
      city: text("city") ?? "",
      countryCode: text("countryCode") ?? "",
      companyName: text("companyName"),
      siren: text("siren"),
      vatNumber: text("vatNumber"),
    }).state;
  } catch {
    throw new CorruptedRecordError("folie_event.selection.billing");
  }
}

/** L'adresse telle que la colonne la garde. */
export function billingColumn(
  billing: BillingDetailsState | null,
): Prisma.InputJsonObject | typeof Prisma.DbNull {
  if (billing === null) {
    return Prisma.DbNull;
  }
  return {
    line1: billing.line1,
    line2: billing.line2,
    postalCode: billing.postalCode,
    city: billing.city,
    countryCode: billing.countryCode,
    companyName: billing.companyName,
    siren: billing.siren,
    vatNumber: billing.vatNumber,
  };
}

function promoUseOf(row: PromoUseRow): PromoUse {
  let discount: PromoDiscount;
  try {
    discount = promoDiscountOf(row.percentOff, row.amountOffCents);
  } catch {
    throw new CorruptedRecordError("folie_event.promo_use.discount");
  }
  return {
    id: row.id,
    promoCodeId: row.promoCodeId,
    code: row.code,
    discount,
    ticketTypeIds: row.ticketTypeIds,
    state: known(HOLD_STATES, row.state, "promo_use.state"),
    takenAt: row.takenAt,
    releasedAt: row.releasedAt,
  };
}

/** La ligne d'une garde neuve. */
export function holdRow(
  selection: SelectionSnapshot,
  hold: SeatHold,
): Prisma.FolieEventSeatHoldCreateManyInput {
  return {
    id: hold.id,
    selectionId: selection.id,
    legalEntityId: selection.legalEntityId,
    eventId: selection.eventId,
    sessionId: hold.sessionId,
    ticketTypeId: hold.ticketTypeId,
    emailHash: emailHashOf(selection.email),
    count: hold.count,
    unitPriceCents: hold.unitPriceCents,
    vatRatePercent: hold.vatRatePercent,
    priceRule: hold.priceRule,
    floorCents: hold.floorCents,
    resaleListingId: hold.resaleListingId ?? null,
    state: hold.state,
    heldAt: hold.heldAt,
    releasedAt: hold.releasedAt,
  };
}
