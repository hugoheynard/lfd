import type { FolieShopSupplier as SupplierRow } from "../../../../platform/database/client/client.js";
import type { SupplierSnapshot } from "../domain/entities/supplier.js";

/** Ligne → instantané du fournisseur, que l'agrégat revalide et que l'écran lit. */
export function toSnapshot(row: SupplierRow): SupplierSnapshot {
  return {
    id: row.id,
    name: row.name,
    countryCode: row.countryCode,
    contact: row.contact,
    currencyCode: row.currencyCode,
    manufacturingLeadDays: row.manufacturingLeadDays,
    transitLeadDays: row.transitLeadDays,
    status: row.status,
  };
}
