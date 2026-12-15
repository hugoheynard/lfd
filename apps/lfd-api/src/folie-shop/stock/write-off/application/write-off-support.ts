import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import type { StockValue } from "../../ledger/domain/entities/stock-value.js";
import { StockShortageError } from "../../ledger/domain/errors/ledger-errors.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { ReservedStock } from "../../reservation/domain/ports/reserved-stock.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { ShelfReader } from "../../shelf/domain/ports/shelf-reader.js";
import { lockSettledBalances } from "../../surplus/application/allocation-lock.js";
import type { WriteOff, WriteOffLine } from "../domain/entities/write-off.js";
import { WRITE_OFF_SOURCE_TYPE } from "../domain/write-off-facts.js";

type LostLine = Omit<WriteOffLine, "binCode">;

/** Ce que des pièces valent au coût moyen du moment. */
export function weightOf(
  lines: readonly LostLine[],
  values: ReadonlyMap<string, StockValue>,
): bigint {
  return lines.reduce(
    (sum, { sku, quantity }) => sum + (values.get(sku)?.averageOf(quantity).value ?? 0n),
    0n,
  );
}

/**
 * **Une perte ne touche pas ce qui est promis** (`plan-stock.md`, § 5.8) : ni
 * une pièce réservée, ni une pièce déjà dans le carton d'un transfert. Au
 * contraire d'un inventaire, elle se demande : elle peut être refusée.
 */
@Injectable()
export class FreeStock {
  constructor(
    private readonly reserved: ReservedStock,
    private readonly reservations: StockReservationRepository,
    private readonly values: StockValues,
    private readonly shelves: ShelfReader,
    private readonly postings: StockPostings,
    private readonly clock: Clock,
  ) {}

  /**
   * Verrouille ces articles et refuse si l'emplacement n'en a pas assez de
   * libres. Rend leur valeur.
   *
   * @throws {StockShortageError} avec ce qui est disponible, et l'adresse si c'est elle qui manque.
   */
  async claim(
    location: StockLocation,
    lines: readonly LostLine[],
  ): Promise<ReadonlyMap<string, StockValue>> {
    const skus = [...new Set(lines.map((line) => line.sku))].sort(compareCodes);
    const values = await this.values.lockMany(skus);
    const keys = skus.map((itemRef) => ({ locationId: location.id, itemRef, lotRef: NO_LOT }));
    const { balances } = await lockSettledBalances(
      this.reserved,
      this.reservations,
      keys,
      this.clock.now(),
    );
    for (const sku of skus) {
      const balance = balances.find((candidate) => candidate.itemRef === sku);
      const free = balance === undefined ? 0 : balance.onHand - balance.reserved;
      const lost = lines
        .filter((line) => line.sku === sku)
        .reduce((sum, line) => sum + line.quantity, 0);
      if (lost > free) {
        throw new StockShortageError(sku, location.name, free);
      }
    }
    const book = await this.shelves.at(binOwnerOf(location), skus);
    const codeOf = (binId: string): string | undefined =>
      book.shelves.find((shelf) => shelf.binId === binId)?.binCode;
    for (const { binId, sku, quantity } of lines) {
      const free = book.freeAt(binId, sku, location.id);
      if (quantity > free) {
        throw new StockShortageError(sku, location.name, free, codeOf(binId));
      }
    }
    return values;
  }

  post(writeOff: WriteOff): Promise<void> {
    return this.postings.post(
      { type: WRITE_OFF_SOURCE_TYPE, id: writeOff.id },
      writeOff.lines.map(({ binId, sku, quantity }) => ({
        kind: "exit",
        reason: "write_off",
        itemRef: sku,
        quantity,
        place: { locationId: writeOff.locationId, binId },
      })),
    );
  }
}

/** À qui sont les adresses : l'entrepôt hôte pour l'en-ligne, sinon l'emplacement lui-même. */
function binOwnerOf(location: StockLocation): string {
  return location.kind === "online" ? (location.hostedInId ?? location.id) : location.id;
}
