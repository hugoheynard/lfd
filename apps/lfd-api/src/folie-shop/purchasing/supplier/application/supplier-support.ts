import type { Journal } from "../../../../platform/journal/journal.js";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";
import type { Supplier } from "../domain/entities/supplier.js";
import { SupplierNameTakenError, SupplierNotFoundError } from "../domain/errors/supplier-errors.js";
import type { SupplierNameHolders } from "../domain/ports/supplier-name-holders.js";
import type { SupplierRepository } from "../domain/ports/supplier.repository.js";
import { SUPPLIER_SUBJECT } from "../domain/supplier-facts.js";

/** Le fournisseur, ou 404. */
export async function requireSupplier(
  suppliers: SupplierRepository,
  id: string,
): Promise<Supplier> {
  const supplier = await suppliers.load(id);
  if (supplier === null) {
    throw new SupplierNotFoundError(id);
  }
  return supplier;
}

/** @throws {SupplierNameTakenError} un AUTRE fournisseur en service porte déjà ce nom. */
export async function assertNameFree(
  holders: SupplierNameHolders,
  supplier: Supplier,
): Promise<void> {
  const holder = await holders.activeHolderOf(supplier.name);
  if (holder !== null && holder !== supplier.id) {
    throw new SupplierNameTakenError(supplier.name);
  }
}

/** Enregistre le fournisseur et inscrit le fait du geste, qui ne dit que son nom. */
export async function saveSupplier(
  ports: { readonly suppliers: SupplierRepository; readonly journal: Journal },
  supplier: Supplier,
  type: JournalFactType,
): Promise<void> {
  await ports.suppliers.save(supplier);
  await ports.journal.append({
    type,
    subjectType: SUPPLIER_SUBJECT,
    subjectId: supplier.id,
    payload: { subjectLabel: supplier.name },
  });
}
