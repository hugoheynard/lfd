import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Les faits d'une perte (`plan-stock.md`, § 5.8) : des valeurs écrites, sans montant. */
export const WRITE_OFF_FACTS = {
  declared: "folie_shop_write_off.declared",
  approved: "folie_shop_write_off.approved",
  rejected: "folie_shop_write_off.rejected",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const WRITE_OFF_SUBJECT = "folie_shop_write_off";

/** La source des mouvements d'une perte au registre : une valeur écrite. */
export const WRITE_OFF_SOURCE_TYPE = "write_off";
