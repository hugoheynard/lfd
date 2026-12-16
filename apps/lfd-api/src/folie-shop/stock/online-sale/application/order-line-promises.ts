import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { StockValues } from "../../ledger/domain/ports/stock-values.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { PreorderReleases, type QuotaKey } from "../../preorder/application/preorder-releases.js";
import type { Preorder } from "../../preorder/domain/entities/preorder.js";
import { PreorderBook } from "../../preorder/domain/ports/preorder-book.js";
import { byReservationLockOrder } from "../../reservation/application/reservation-support.js";
import type { StockReservation } from "../../reservation/domain/entities/stock-reservation.js";
import {
  ReservedStock,
  type StockReservationKey,
} from "../../reservation/domain/ports/reserved-stock.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { StockGestureLock } from "../../shared/domain/ports/stock-gesture-lock.js";
import {
  DuplicateOrderLineError,
  OrderLineAlreadyPromisedError,
} from "../domain/errors/online-sale-errors.js";
import { orderLineGesture, orderLineHolder } from "../domain/order-line.js";
import { OrderLineSaleRepository } from "../domain/ports/order-line-sale.repository.js";

/**
 * Ce que le geste va verrouiller ensuite. Solder une promesse échue prend déjà
 * des soldes et des contingents : ceux-là se prennent avec, dans l'ordre de tous.
 */
export interface ComingPromises {
  /** Les soldes à réserver. Lus seulement s'il y a une promesse échue à solder. */
  readonly balances: () => Promise<readonly StockReservationKey[]>;
  readonly quotas: readonly QuotaKey[];
}

/** Les promesses échues de lignes qui n'en ont aucune autre. */
interface DuePromises {
  readonly reservations: readonly StockReservation[];
  readonly preorders: readonly Preorder[];
}

/**
 * **Une ligne de commande n'a qu'une promesse** : la vendre fait partir tout ce
 * qu'elle tient, donc une seconde réservation ferait partir ses pièces deux
 * fois. Un verrou par ligne range deux demandes l'une derrière l'autre ; il se
 * prend avant tout verrou de stock.
 *
 * Une promesse échue ne compte plus (`plan-stock.md`, § 5.4), balayée ou non :
 * la ligne la solde elle-même, puis se promet de nouveau.
 */
@Injectable()
export class OrderLinePromises {
  constructor(
    private readonly lock: StockGestureLock,
    private readonly values: StockValues,
    private readonly reserved: ReservedStock,
    private readonly reservations: StockReservationRepository,
    private readonly preorders: PreorderBook,
    private readonly releases: PreorderReleases,
    private readonly sales: OrderLineSaleRepository,
    private readonly clock: Clock,
  ) {}

  /** @throws {DuplicateOrderLineError | OrderLineAlreadyPromisedError} */
  async claim(orderLineRefs: readonly string[], coming: ComingPromises): Promise<void> {
    const sorted = [...orderLineRefs].sort(compareCodes);
    const twice = sorted.find((ref, index) => ref === sorted[index - 1]);
    if (twice !== undefined) {
      throw new DuplicateOrderLineError(twice);
    }
    for (const ref of sorted) {
      await this.lock.hold(orderLineGesture(ref));
    }
    const skus = skusOf(await this.dueOf(sorted));
    if (skus.length > 0) {
      // La valeur d'abord, comme toute écriture au stock : une vente ou un
      // réacheminement de la ligne passe avant, ou après, jamais pendant.
      await this.values.lockMany(skus);
      await this.settle(await this.dueOf(sorted), coming);
    }
  }

  /**
   * Les précommandes se lisent avant les réservations, et les départs après :
   * c'est le sens dans lequel une promesse avance, aucune n'échappe aux trois.
   *
   * @throws {OrderLineAlreadyPromisedError} une ligne a une promesse en cours, ou est partie.
   */
  private async dueOf(refs: readonly string[]): Promise<DuePromises> {
    const now = this.clock.now();
    const reservations: StockReservation[] = [];
    const preorders: Preorder[] = [];
    for (const ref of refs) {
      const preorder = await this.preorders.waitingFor(ref);
      const held = await this.reservations.liveOf(orderLineHolder(ref));
      if (held.some((reservation) => !reservation.isDue(now))) {
        throw new OrderLineAlreadyPromisedError(ref, "reserved");
      }
      if (preorder !== null && !preorder.isDue(now)) {
        throw new OrderLineAlreadyPromisedError(ref, "preordered");
      }
      if ((await this.sales.load(ref)) !== null) {
        throw new OrderLineAlreadyPromisedError(ref, "sold");
      }
      reservations.push(...held);
      preorders.push(...(preorder === null ? [] : [preorder]));
    }
    return { reservations, preorders };
  }

  /** Les soldes de l'échu et de l'à-poser ensemble, puis les contingents. */
  private async settle(due: DuePromises, coming: ComingPromises): Promise<void> {
    const now = this.clock.now();
    await this.reserved.lock([...due.reservations, ...(await coming.balances())]);
    for (const reservation of [...due.reservations].sort(byReservationLockOrder)) {
      reservation.expire(now);
      await this.reservations.settle(reservation);
    }
    if (due.preorders.length > 0) {
      await this.releases.settleDueAt([...due.preorders, ...coming.quotas]);
    }
  }
}

function skusOf({ reservations, preorders }: DuePromises): readonly string[] {
  return [
    ...new Set([...reservations.map(({ itemRef }) => itemRef), ...preorders.map(({ sku }) => sku)]),
  ].sort(compareCodes);
}
