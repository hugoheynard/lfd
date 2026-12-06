import type { BillingAddressPayload, FulfillmentMethod, FulfillmentWindow } from "@lfd/contracts";

/**
 * Où en est une commande directe, dans les mots du commerce. Ni brouillon, ni
 * annulée : celles-là ne sont pas servies.
 */
export type DirectOrderStatus =
  | "placed"
  | "confirmed"
  | "in_production"
  | "ready"
  | "partially_handed_over"
  | "fulfilled"
  | "no_show";

/** Une commande passée par la boutique ou le panier, hors planificateur. */
export interface CompanyDirectOrder {
  readonly id: string;
  readonly orderNumber: string;
  /** Le jour servi, `AAAA-MM-JJ`. */
  readonly serviceDay: string;
  readonly method: FulfillmentMethod;
  readonly deliveryAddress: BillingAddressPayload | null;
  /** Le point de retrait (site) figé à la passation ; `null` en livraison. */
  readonly pickupAddressId: string | null;
  /** Le créneau convenu ; `null` quand la commande n'en a convenu aucun. */
  readonly window: FulfillmentWindow | null;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
  readonly status: DirectOrderStatus;
}

/** La période lue, bornes comprises (`AAAA-MM-JJ`). */
export interface CompanyDirectOrdersPeriod {
  readonly companyId: string;
  readonly from: string;
  readonly to: string;
}

/**
 * **« Quelles commandes cette société a-t-elle passées en direct sur ces
 * jours ? »** — déclaré par le planificateur, implémenté par le commerce
 * (décidé par Hugo le 2026-12-06) : le planificateur les montre en lecture
 * seule, pour les recopier dans une commande planifiée.
 *
 * Une requête murée par la société, bornée à la période. Les commandes issues
 * d'une colonne n'y sont pas (elles se lisent par leur colonne), ni les
 * annulées ni les brouillons. Triées par jour puis par numéro.
 */
export abstract class CompanyDirectOrders {
  abstract ofPeriod(period: CompanyDirectOrdersPeriod): Promise<readonly CompanyDirectOrder[]>;
}
