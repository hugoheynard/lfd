import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { InvalidHostError } from "../../location/domain/errors/location-errors.js";
import type { Receipt } from "../domain/entities/receipt.js";
import { ReceiptNotFoundError } from "../domain/errors/receipt-errors.js";
import type { ReceiptRepository } from "../domain/ports/receipt.repository.js";
import { RECEIPT_SUBJECT } from "../domain/receipt-facts.js";

/** Les ports d'un geste qui charge, mute et enregistre une réception. */
export interface ReceiptGesturePorts {
  readonly receipts: ReceiptRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** La réception, ou 404. */
export async function requireReceipt(receipts: ReceiptRepository, id: string): Promise<Receipt> {
  const receipt = await receipts.load(id);
  if (receipt === null) {
    throw new ReceiptNotFoundError(id);
  }
  return receipt;
}

/** Inscrit un fait de la réception, citée par le numéro de son conteneur. */
export function journalReceipt(
  journal: Journal,
  receipt: Receipt,
  type: JournalFactType,
  detail: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  return journal.append({
    type,
    subjectType: RECEIPT_SUBJECT,
    subjectId: receipt.id,
    payload: { subjectLabel: receipt.shipmentReference, ...detail },
  });
}

/**
 * Le cycle des gestes simples : charger sous verrou, muter par une méthode de
 * l'agrégat, enregistrer et journaliser dans une transaction, et rien si la
 * méthode dit que rien ne change.
 *
 * @param mutate rend le détail du fait, ou `null` si rien ne change.
 */
export async function mutateReceipt(
  ports: ReceiptGesturePorts,
  receiptId: string,
  type: JournalFactType,
  mutate: (
    receipt: Receipt,
  ) => Readonly<Record<string, unknown>> | null | Promise<Readonly<Record<string, unknown>> | null>,
): Promise<void> {
  await ports.uow.run(async () => {
    const receipt = await requireReceipt(ports.receipts, receiptId);
    const detail = await mutate(receipt);
    if (detail !== null) {
      await ports.receipts.save(receipt);
      await journalReceipt(ports.journal, receipt, type, detail);
    }
  });
}

/**
 * L'adresse où la réception range : celle qu'on a choisie, ou celle avec
 * laquelle l'entrepôt est né (`GENERAL`).
 *
 * @throws {InvalidHostError | StockLocationNotActiveError | StockBinNotFoundError}
 */
export function receivingBin(warehouse: StockLocation, binId: string | null): string {
  if (warehouse.kind !== "warehouse") {
    throw new InvalidHostError(warehouse.name);
  }
  const chosen = binId ?? warehouse.bins.find((bin) => bin.founding)?.id ?? "";
  warehouse.assertHolds(chosen, null);
  return chosen;
}
