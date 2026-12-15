import { Injectable } from "@nestjs/common";

import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { byReservationLockOrder } from "../../reservation/application/reservation-support.js";
import {
  describeHolder,
  type StockReservation,
  type StockReservationHolder,
} from "../../reservation/domain/entities/stock-reservation.js";
import {
  ReservedStock,
  type StockReservationKey,
} from "../../reservation/domain/ports/reserved-stock.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import type { Transfer } from "../../transfer/domain/entities/transfer.js";
import { TRANSFER_HOLDER_TYPE } from "../../transfer/domain/ports/transfer-reservations.js";
import { TransferRepository } from "../../transfer/domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../../transfer/domain/transfer-facts.js";
import { saveTransfer } from "../../transfer/application/transfer-support.js";
import {
  balanceKey,
  holdersToRelease,
  holderKey,
  type StockDelta,
} from "../domain/reservation-surplus.js";
import { ReservationsMovedError } from "../domain/surplus-errors.js";
import { lockSettledBalances } from "./allocation-lock.js";

/** Un détenteur qui a perdu sa promesse. `name` : le numéro du transfert, sinon ce qui le désigne. */
export interface ReleasedHolder extends StockReservationHolder {
  readonly name: string;
}

/** Ce que le premier temps a vu et verrouillé. */
export interface ForeseenSurplus {
  readonly keys: readonly StockReservationKey[];
  readonly transfers: ReadonlyMap<string, Transfer>;
  /** Les articles dont la valeur est à verrouiller, en plus de ceux du constat. */
  readonly itemRefs: readonly string[];
}

/**
 * **Le constat gagne toujours** (`plan-stock.md`, § 5.3, § 8) : quand un
 * inventaire ou une vente de boutique laisse moins de pièces que de
 * promesses, les promesses en surplus sont relâchées, et un transfert préparé
 * qui en perd une revient au brouillon.
 *
 * En deux temps, parce que l'ordre des verrous l'impose : les transferts (par
 * id) avant la valeur des articles, les promesses après. L'appelant verrouille
 * la valeur entre les deux. Une promesse née entre-temps fait refuser le
 * geste, jamais s'interbloquer.
 */
@Injectable()
export class SurplusReservations {
  constructor(
    private readonly reserved: ReservedStock,
    private readonly reservations: StockReservationRepository,
    private readonly transfers: TransferRepository,
    private readonly journal: Journal,
    private readonly clock: Clock,
  ) {}

  /** Verrouille les transferts qui promettent des pièces de ces lignes de solde. */
  async foresee(keys: readonly StockReservationKey[]): Promise<ForeseenSurplus> {
    const now = this.clock.now();
    const live = (await this.reserved.liveAt(keys)).filter((held) => !held.isDue(now));
    const holders = new Map(live.map(({ holder }) => [holderKey(holder), holder]));
    const transfers = new Map<string, Transfer>();
    const ids = [...holders.values()]
      .filter((holder) => holder.type === TRANSFER_HOLDER_TYPE)
      .map((holder) => holder.id);
    for (const id of ids.sort(compareCodes)) {
      const transfer = await this.transfers.load(id);
      if (transfer !== null) {
        transfers.set(id, transfer);
      }
    }
    const all = await this.allHeldBy([...holders.values()]);
    return {
      keys: uniqueKeys([...keys, ...all]),
      transfers,
      itemRefs: all.map((reservation) => reservation.itemRef),
    };
  }

  /**
   * Relâche ce que le constat ne couvre plus. À appeler une fois la valeur des
   * articles verrouillée, avant d'écrire le constat au registre.
   *
   * @throws {ReservationsMovedError} une promesse est née depuis {@link foresee}.
   */
  async cover(
    deltas: readonly StockDelta[],
    foreseen: ForeseenSurplus,
  ): Promise<readonly ReleasedHolder[]> {
    const now = this.clock.now();
    const keys = uniqueKeys([...foreseen.keys, ...deltas]);
    const locked = await lockSettledBalances(this.reserved, this.reservations, keys, now);
    const holders = holdersToRelease(deltas, locked.balances, await this.reserved.liveAt(deltas));
    const held = await this.allHeldBy(holders);
    const unseen = held.find(
      ({ id, holder }) =>
        !locked.reservationIds.has(id) ||
        (holder.type === TRANSFER_HOLDER_TYPE && !foreseen.transfers.has(holder.id)),
    );
    if (unseen !== undefined) {
      throw new ReservationsMovedError(describeHolder(unseen.holder));
    }
    for (const reservation of [...held].sort(byReservationLockOrder)) {
      reservation.release(now);
      await this.reservations.settle(reservation);
    }
    const released: ReleasedHolder[] = [];
    for (const holder of holders) {
      released.push(await this.told(holder, foreseen));
    }
    return released;
  }

  /** Un transfert préparé revient au brouillon ; ce qui y est déjà pris reste noté. */
  private async told(
    holder: StockReservationHolder,
    { transfers }: ForeseenSurplus,
  ): Promise<ReleasedHolder> {
    const transfer = holder.type === TRANSFER_HOLDER_TYPE ? transfers.get(holder.id) : undefined;
    if (transfer === undefined) {
      return { ...holder, name: describeHolder(holder) };
    }
    transfer.reopen();
    await saveTransfer(
      { transfers: this.transfers, journal: this.journal },
      transfer,
      TRANSFER_FACTS.reopened,
    );
    return { ...holder, name: transfer.reference };
  }

  private async allHeldBy(
    holders: readonly StockReservationHolder[],
  ): Promise<readonly StockReservation[]> {
    const held: StockReservation[] = [];
    for (const holder of holders) {
      held.push(...(await this.reservations.liveOf(holder)));
    }
    return held;
  }
}

function uniqueKeys(keys: readonly StockReservationKey[]): readonly StockReservationKey[] {
  return [
    ...new Map(
      keys.map(({ locationId, itemRef, lotRef }) => {
        const key = { locationId, itemRef, lotRef };
        return [balanceKey(key), key];
      }),
    ).values(),
  ];
}
