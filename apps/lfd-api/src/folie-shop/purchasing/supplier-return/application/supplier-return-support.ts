import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { SupplierReader } from "../../supplier/domain/ports/supplier.reader.js";
import type { SupplierReturnLine } from "../domain/entities/supplier-return-state.js";
import type { SupplierReturn } from "../domain/entities/supplier-return.js";
import { SupplierReturnNotFoundError } from "../domain/errors/supplier-return-errors.js";
import type { SupplierReturnRepository } from "../domain/ports/supplier-return.repository.js";
import { SUPPLIER_RETURN_SUBJECT } from "../domain/supplier-return-facts.js";

/** Les ports d'un geste qui charge, mute et enregistre un retour. */
export interface ReturnGesturePorts {
  readonly returns: SupplierReturnRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** Un retour porte des centaines de lignes : la transaction grandit avec lui. */
export const RETURN_STOCK_TIMEOUT_MS = 30_000;

/** Le retour, ou 404. */
export async function requireReturn(
  returns: SupplierReturnRepository,
  id: string,
): Promise<SupplierReturn> {
  const supplierReturn = await returns.load(id);
  if (supplierReturn === null) {
    throw new SupplierReturnNotFoundError(id);
  }
  return supplierReturn;
}

/** Enregistre le retour et inscrit le fait du geste, cité par son numéro, jamais par un montant. */
export async function saveReturn(
  ports: Pick<ReturnGesturePorts, "returns" | "journal">,
  supplierReturn: SupplierReturn,
  type: JournalFactType,
  detail: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  await ports.returns.save(supplierReturn);
  await ports.journal.append({
    type,
    subjectType: SUPPLIER_RETURN_SUBJECT,
    subjectId: supplierReturn.id,
    payload: { subjectLabel: supplierReturn.reference, ...detail },
  });
}

/**
 * Le cycle d'un geste : charger sous verrou, muter par une méthode de
 * l'agrégat, enregistrer et journaliser dans une transaction, et rien si la
 * méthode dit que rien ne change.
 *
 * @param mutate rend le détail du fait, ou `null` si rien ne change.
 */
export async function mutateReturn(
  ports: ReturnGesturePorts,
  returnId: string,
  type: JournalFactType,
  mutate: (supplierReturn: SupplierReturn) => Promise<Readonly<Record<string, unknown>> | null>,
): Promise<void> {
  await ports.uow.run(
    async () => {
      const supplierReturn = await requireReturn(ports.returns, returnId);
      const detail = await mutate(supplierReturn);
      if (detail !== null) {
        await saveReturn(ports, supplierReturn, type, detail);
      }
    },
    { timeoutMs: RETURN_STOCK_TIMEOUT_MS },
  );
}

/** Comment le journal cite une ligne. */
export function citedLine(line: SupplierReturnLine): Readonly<Record<string, unknown>> {
  const { sku, pieces, reason, locationName, binCode } = line;
  return { sku, pieces, reason, location: locationName, bin: binCode };
}

/** Comment le journal cite le retour entier : son fournisseur et ses pièces. */
export async function citedReturn(
  suppliers: SupplierReader,
  supplierReturn: SupplierReturn,
): Promise<Readonly<Record<string, unknown>>> {
  const { supplierId, pieces } = supplierReturn;
  const supplier = await suppliers.one(supplierId);
  return { supplierId, supplier: supplier?.name ?? supplierId, pieces };
}
