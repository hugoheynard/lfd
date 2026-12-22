import type { OrderClientele, PaymentStatus, SheetContact } from "@lfd/contracts";
import type { ProductionBatchSheet } from "@lfd/backoffice-contracts";

import { offerMarkOf, settlementRegimeOf } from "../domain/services/settlement-regime.js";
import type { IntendedSettlement } from "../domain/value-objects/intended-settlement.js";
import {
  OUTSIDE_SETTLEMENT_SELECT,
  outsideSettlementOf,
  type OutsideSettlementColumns,
} from "./outside-settlement.view.js";
import { sheetCustomerPhoneOf } from "./sheet-customer-phone.js";
import { sheetSettlementOf } from "./sheet-settlement.js";
import { siteIdOf } from "./pickup-site.parse.js";

/** Ce que la fiche de l'aperçu ajoute à la feuille d'atelier. */
export type ProductionBatchSheetExtras = Pick<
  ProductionBatchSheet,
  "clientele" | "pickupSiteId" | "customerPhone" | "settlement"
>;

/** Les colonnes que {@link productionBatchSheetExtrasOf} lit, en plus de la fiche. */
export const PRODUCTION_BATCH_SHEET_EXTRAS_SELECT = {
  clientele: true,
  ...OUTSIDE_SETTLEMENT_SELECT,
  paymentStatus: true,
  totalCents: true,
  offerNature: true,
  intendedSettlement: true,
} as const;

/** Ce que la ligne porte pour composer le supplément. */
export interface ProductionBatchSheetExtrasRow extends OutsideSettlementColumns {
  readonly clientele: OrderClientele | null;
  readonly paymentStatus: PaymentStatus;
  readonly totalCents: number;
  readonly offerNature: string | null;
  readonly intendedSettlement: IntendedSettlement | null;
  readonly fulfillmentMethod: string;
  readonly company: object | null;
  readonly placedBy: { readonly phone: string };
}

/**
 * **Le supplément de la fiche de l'aperçu** — téléphone, règlement, clientèle,
 * point de retrait —, composé par les fonctions mêmes de l'arrêt
 * (`sheetCustomerPhoneOf`, `sheetSettlementOf`, `siteIdOf`) : le tableau de
 * l'écran et celui du dossier figé ne disent pas deux numéros ni deux
 * règlements. Le total n'est lu que pour le régime ; il ne sort pas.
 */
export function productionBatchSheetExtrasOf(
  row: ProductionBatchSheetExtrasRow,
  contact: SheetContact | null,
  pickupAddress: unknown,
): ProductionBatchSheetExtras {
  return {
    clientele: row.clientele,
    pickupSiteId: row.fulfillmentMethod === "delivery" ? null : siteIdOf(pickupAddress),
    // L'acheteur n'est le repli que sans société : un pro a son détenteur.
    customerPhone: sheetCustomerPhoneOf(contact, row.company === null ? row.placedBy : null),
    settlement: sheetSettlementOf(
      settlementRegimeOf(
        row.paymentStatus,
        row.totalCents,
        row.settlementVenue,
        offerMarkOf(row.offerNature),
        row.intendedSettlement,
      ),
      outsideSettlementOf(row),
    ),
  };
}
