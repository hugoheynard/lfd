import type { SaleUnit } from "@lfd/money";

import type { DepartingGestureMode } from "../../../domain/value-objects/departing-gesture.js";

/** Une ligne d'un complément « geste commercial », et le geste qui fait son prix. */
export interface MovableGestureLine {
  readonly sku: string;
  readonly saleUnit: SaleUnit;
  /** Des grammes pour un article au poids. */
  readonly quantity: number;
  readonly unitPriceMillicents: number;
  readonly lineTotalCents: number;
  /** `null` : la ligne ne dit pas son geste, il ne se recopie pas. */
  readonly gesture: {
    readonly mode: DepartingGestureMode;
    /** Points de base d'un `percent`, millicentimes d'un `unit_price` ; `null` pour `offered`. */
    readonly value: number | null;
    readonly chainUnitMillicents: number;
    readonly reasonCode: string;
  } | null;
}

/** Un complément « geste commercial » encore vivant, tel que sa commande le porte. */
export interface MovableGestureOrder {
  readonly orderId: string;
  readonly orderNumber: string;
  /** Remis et pas annulé : le seul état qui se ramène. */
  readonly handedOver: boolean;
  /** Ce qu'il facture, en centimes. */
  readonly totalHtCents: number;
  readonly totalCents: number;
  readonly lines: readonly MovableGestureLine[];
}

/**
 * Port de **lecture** des compléments « geste commercial » d'une commande qui
 * peuvent être ramenés sur son bon, par ordre d'écriture. Un complément déjà
 * ramené n'y est plus. À part de `GestureSupplementsReader`, qui ne dit que les
 * articles (ISP).
 */
export abstract class MovableGestureOrdersReader {
  abstract onOrigin(originOrderId: string): Promise<readonly MovableGestureOrder[]>;
}
