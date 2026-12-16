import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import type { StockValue } from "../../ledger/domain/entities/stock-value.js";
import { StockShortageError } from "../../ledger/domain/errors/ledger-errors.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import {
  ReservedStock,
  type ReservedBalance,
} from "../../reservation/domain/ports/reserved-stock.js";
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

/** Des pièces à prendre à un emplacement, adresse par adresse. */
export interface StockTake {
  readonly location: StockLocation;
  readonly lines: readonly LostLine[];
}

/**
 * **Une perte ne touche pas ce qui est promis** (`plan-stock.md`, § 5.8) : ni
 * une pièce réservée, ni une pièce déjà dans le carton d'un transfert. Au
 * contraire d'un inventaire, elle se demande : elle peut être refusée. Un
 * retour au fournisseur (§ 4.8) obéit à la même règle.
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

  /** {@link FreeStock.claimAll} pour un seul emplacement. */
  claim(
    location: StockLocation,
    lines: readonly LostLine[],
  ): Promise<ReadonlyMap<string, StockValue>> {
    return this.claimAll([{ location, lines }]);
  }

  /**
   * Verrouille ces articles et refuse si un emplacement n'en a pas assez de
   * libres. Rend leur valeur. Toutes les valeurs, puis tous les soldes, dans
   * l'ordre des SKU : emplacement par emplacement, deux gestes se croiseraient.
   *
   * @throws {StockShortageError} avec ce qui est disponible, et l'adresse si c'est elle qui manque.
   */
  async claimAll(takes: readonly StockTake[]): Promise<ReadonlyMap<string, StockValue>> {
    const skus = skusOf(takes.flatMap((take) => take.lines));
    const values = await this.values.lockMany(skus);
    const keys = skus.flatMap((itemRef) =>
      takes
        .filter((take) => take.lines.some((line) => line.sku === itemRef))
        .map((take) => ({ locationId: take.location.id, itemRef, lotRef: NO_LOT }))
        .sort((a, b) => compareCodes(a.locationId, b.locationId)),
    );
    const { balances } = await lockSettledBalances(
      this.reserved,
      this.reservations,
      keys,
      this.clock.now(),
    );
    for (const take of takes) {
      assertUnpromised(take, balances);
      await this.assertOnShelves(take);
    }
    return values;
  }

  private async assertOnShelves({ location, lines }: StockTake): Promise<void> {
    const book = await this.shelves.at(binOwnerOf(location), skusOf(lines));
    const codeOf = (binId: string): string | undefined =>
      book.shelves.find((shelf) => shelf.binId === binId)?.binCode;
    for (const { binId, sku, quantity } of lines) {
      const free = book.freeAt(binId, sku, location.id);
      if (quantity > free) {
        throw new StockShortageError(sku, location.name, free, codeOf(binId));
      }
    }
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

function assertUnpromised(
  { location, lines }: StockTake,
  balances: readonly ReservedBalance[],
): void {
  for (const sku of skusOf(lines)) {
    const balance = balances.find(
      (candidate) => candidate.itemRef === sku && candidate.locationId === location.id,
    );
    const free = balance === undefined ? 0 : balance.onHand - balance.reserved;
    const taken = lines
      .filter((line) => line.sku === sku)
      .reduce((sum, line) => sum + line.quantity, 0);
    if (taken > free) {
      throw new StockShortageError(sku, location.name, free);
    }
  }
}

function skusOf(lines: readonly LostLine[]): readonly string[] {
  return [...new Set(lines.map((line) => line.sku))].sort(compareCodes);
}
