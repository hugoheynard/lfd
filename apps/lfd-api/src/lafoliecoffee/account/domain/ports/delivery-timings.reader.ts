import type { DeliverySpecs } from "@lfd/contracts";

/** L'horaire réglé sur une adresse de livraison. */
export type DeliveryTiming = Pick<DeliverySpecs, "windowMode" | "deadlines" | "slotList">;

/** Une adresse de livraison vue par son horaire : son nom, jamais sa rue. */
export interface CompanyDeliveryTiming {
  readonly companyId: string;
  readonly label: string;
  /** `null` : rien de réglé ; `unreadable` : des consignes rangées illisibles. */
  readonly timing: DeliveryTiming | "unreadable" | null;
}

/**
 * Les horaires de livraison de **tout le portefeuille**, en une lecture — pour
 * l'export. Le carnet complet d'une société reste à `CompanyAddressReader`.
 */
export abstract class DeliveryTimingsReader {
  /** Les adresses vivantes, celle par défaut en tête de chaque société. */
  abstract all(): Promise<readonly CompanyDeliveryTiming[]>;
}
