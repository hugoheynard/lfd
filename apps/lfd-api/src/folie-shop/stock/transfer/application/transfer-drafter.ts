import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { Transfer } from "../domain/entities/transfer.js";
import { TransferNumbering } from "../domain/ports/transfer-numbering.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { transferReference } from "../domain/value-objects/transfer-values.js";
import { saveTransfer } from "./transfer-support.js";

export interface DraftTransferPayload {
  readonly originLocationId: string;
  readonly destinationLocationId: string;
  readonly expectedArrivalOn: string | null;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
}

/** Ce qu'ouvrir un brouillon demande. */
export interface DraftingPorts {
  readonly transfers: TransferRepository;
  readonly locations: StockLocationRepository;
  readonly numbering: TransferNumbering;
  readonly journal: Journal;
  readonly ids: IdGenerator;
  readonly clock: Clock;
  readonly kits: VirtualKitsReader;
}

/**
 * Ouvre un transfert en brouillon, et rend son identifiant (`plan-stock.md`,
 * § 5.7). À appeler dans une unité de travail.
 *
 * @throws {VirtualKitNotStockedError} une ligne vise un kit virtuel.
 */
export async function draftTransfer(
  ports: DraftingPorts,
  payload: DraftTransferPayload,
): Promise<string> {
  const origin = await requireLocation(ports.locations, payload.originLocationId);
  const destination = await requireLocation(ports.locations, payload.destinationLocationId);
  await refuseVirtualKits(
    ports.kits,
    payload.lines.map(({ sku }) => sku),
    "moved",
  );
  const draftedAt = ports.clock.now();
  const year = Number(instantToLocal(draftedAt).day.slice(0, 4));
  const transfer = Transfer.draft({
    id: ports.ids.next(),
    reference: transferReference(year, await ports.numbering.next(year)),
    origin,
    destination,
    expectedArrivalOn: payload.expectedArrivalOn,
    lines: payload.lines,
    draftedAt,
  });
  await saveTransfer(ports, transfer, TRANSFER_FACTS.drafted, {
    originLocationId: origin.id,
    origin: origin.name,
    destinationLocationId: destination.id,
    destination: destination.name,
    expectedArrivalOn: transfer.expectedArrivalOn,
    lines: transfer.lines.map(({ sku, quantity }) => ({ sku, quantity })),
  });
  return transfer.id;
}

/** Le même geste, pour qui ouvre un brouillon sans le saisir : une proposition de réassort (§ 10.1). */
@Injectable()
export class TransferDrafter {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly locations: StockLocationRepository,
    private readonly numbering: TransferNumbering,
    private readonly journal: Journal,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly kits: VirtualKitsReader,
  ) {}

  /** À appeler dans une unité de travail. */
  draft(payload: DraftTransferPayload): Promise<string> {
    const { transfers, locations, numbering, journal, ids, clock, kits } = this;
    const ports = { transfers, locations, numbering, journal, ids, clock, kits };
    return draftTransfer(ports, payload);
  }
}
