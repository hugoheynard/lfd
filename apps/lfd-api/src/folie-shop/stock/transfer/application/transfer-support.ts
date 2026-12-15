import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { StockPlace } from "../../ledger/domain/stock-posting-line.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import type { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { requireLocation } from "../../location/application/location-support.js";
import type { Transfer } from "../domain/entities/transfer.js";
import { TransferNotFoundError } from "../domain/errors/transfer-errors.js";
import type { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_SUBJECT } from "../domain/transfer-facts.js";

/** Un transfert porte des centaines d'adresses : la transaction qui bouge le stock grandit avec lui. */
export const TRANSFER_TIMEOUT_MS = 30_000;

type Detail = Readonly<Record<string, unknown>>;

/** Les ports d'un geste qui charge, mute et enregistre un transfert. */
export interface TransferGesturePorts {
  readonly transfers: TransferRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** Le transfert, ou 404. */
export async function requireTransfer(
  transfers: TransferRepository,
  id: string,
): Promise<Transfer> {
  const transfer = await transfers.load(id);
  if (transfer === null) {
    throw new TransferNotFoundError(id);
  }
  return transfer;
}

/** Enregistre le transfert et inscrit le fait du geste, cité par son numéro. */
export async function saveTransfer(
  ports: Pick<TransferGesturePorts, "transfers" | "journal">,
  transfer: Transfer,
  type: JournalFactType,
  detail: Detail = {},
): Promise<void> {
  await ports.transfers.save(transfer);
  await ports.journal.append({
    type,
    subjectType: TRANSFER_SUBJECT,
    subjectId: transfer.id,
    payload: { subjectLabel: transfer.reference, ...detail },
  });
}

/**
 * Le cycle d'un geste : charger sous verrou, muter par une méthode de
 * l'agrégat, enregistrer et journaliser dans une transaction, et rien si la
 * méthode dit que rien ne change.
 *
 * @param mutate rend le détail du fait, ou `null` si rien ne change.
 */
export async function mutateTransfer(
  ports: TransferGesturePorts,
  transferId: string,
  type: JournalFactType,
  mutate: (transfer: Transfer) => Detail | null | Promise<Detail | null>,
): Promise<void> {
  await ports.uow.run(
    async () => {
      const transfer = await requireTransfer(ports.transfers, transferId);
      const detail = await mutate(transfer);
      if (detail !== null) {
        await saveTransfer(ports, transfer, type, detail);
      }
    },
    { timeoutMs: TRANSFER_TIMEOUT_MS },
  );
}

/** L'emplacement qui tient les adresses de `location` : l'hôte pour l'en-ligne, sinon lui-même. */
async function binOwner(
  locations: StockLocationRepository,
  location: StockLocation,
): Promise<StockLocation> {
  return location.kind === "online" && location.hostedInId !== null
    ? requireLocation(locations, location.hostedInId)
    : location;
}

/** Refuse une adresse où l'origine ne peut pas tenir de pièces. */
export async function assertPickedFrom(
  locations: StockLocationRepository,
  originId: string,
  binIds: readonly string[],
): Promise<void> {
  if (binIds.length === 0) {
    return;
  }
  const origin = await requireLocation(locations, originId);
  const owner = await binOwner(locations, origin);
  for (const binId of new Set(binIds)) {
    origin.assertHolds(binId, owner);
  }
}

/**
 * Où les pièces entrent : l'adresse choisie, ou celle avec laquelle la
 * destination est née (`GENERAL`, `QUARANTAINE`) — celle de son entrepôt pour
 * l'en-ligne.
 */
export async function receivingPlace(
  locations: StockLocationRepository,
  destinationId: string,
  binId: string | null,
): Promise<StockPlace> {
  const destination = await requireLocation(locations, destinationId);
  const owner = await binOwner(locations, destination);
  const chosen = binId ?? owner.bins.find((bin) => bin.founding)?.id ?? "";
  destination.assertHolds(chosen, owner);
  return { locationId: destinationId, binId: chosen };
}
