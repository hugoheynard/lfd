import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits du **dépôt sur Chorus Pro**, sous le sujet `invoice`. Les valeurs
 * sont celles qui ont été écrites ; elles ne se renomment pas.
 */
export const CHORUS_DEPOSIT_FACTS = {
  /** Déposée sur Chorus Pro, à la main : le délai de paiement part de ce jour. */
  deposited: "invoice.chorus_deposited",
  /** Rejetée par Chorus Pro, avec le motif du portail. */
  rejected: "invoice.chorus_rejected",
  /** Mise en paiement par Chorus Pro — informatif. */
  accepted: "invoice.chorus_accepted",
} as const satisfies Readonly<Record<string, JournalFactType>>;
