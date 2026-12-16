import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { ORDER_LINE_HOLDER_TYPE, orderLineHolder } from "../../online-sale/domain/order-line.js";
import { byReservationLockOrder } from "../../reservation/application/reservation-support.js";
import { StockReservation } from "../../reservation/domain/entities/stock-reservation.js";
import type {
  ReservedBalance,
  StockReservationKey,
} from "../../reservation/domain/ports/reserved-stock.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { StockAnnouncer } from "../../shared/application/stock-announcer.js";
import { ReservationsMovedError } from "../../surplus/domain/surplus-errors.js";
import {
  SellingSourcesReader,
  type SellingSource,
} from "../domain/ports/selling-sources.reader.js";
import { ORDER_LINE_SUBJECT, REROUTING_FACTS } from "../domain/rerouting-facts.js";
import { FulfillmentRouting } from "../domain/services/fulfillment-routing.js";
import { OfferedPieces } from "../domain/services/offered-pieces.js";

/** Une ligne de commande qui vient de perdre ses réservations, et ce qu'elles tenaient. */
export interface LostOrderLine {
  readonly orderLineRef: string;
  readonly reservations: readonly StockReservation[];
}

/** Ce qu'une ligne est devenue ; `destination` à `null` : aucune source ne peut la servir. */
export interface ReroutedOrderLine {
  readonly orderLineRef: string;
  readonly destination: string | null;
}

/** Ce que le constat a verrouillé, et les emplacements où il retire des pièces. */
export interface ReroutingGround {
  readonly sources: readonly SellingSource[];
  readonly balances: readonly ReservedBalance[];
  readonly shortAt: ReadonlySet<string>;
}

/**
 * **Une commande en ligne dont la source n'a plus les pièces repart d'une
 * autre** (`plan-stock.md`, § 7.4, § 8) : le stock du web d'abord, puis les
 * boutiques qui expédient, dans leur ordre. Une commande à retirer en boutique
 * aussi : elle sera expédiée, et c'est la boutique en ligne qui le dit au client.
 *
 * Dans la transaction du constat : la pièce promise au client et celle qu'on
 * retire ne se croisent jamais. La ligne repart en entier, ou pas du tout.
 */
@Injectable()
export class OrderLineRerouting {
  constructor(
    private readonly sources: SellingSourcesReader,
    private readonly reservations: StockReservationRepository,
    private readonly announcer: StockAnnouncer,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /** Les sources d'où une ligne peut être expédiée. */
  async candidates(): Promise<readonly SellingSource[]> {
    return (await this.sources.open()).filter(({ shipping }) => shipping);
  }

  /**
   * Les soldes que ces réservations pourraient rejoindre : le constat les
   * verrouille AVEC les siens, dans l'ordre de tous.
   */
  keysOf(
    held: readonly StockReservation[],
    sources: readonly SellingSource[],
  ): readonly StockReservationKey[] {
    return held
      .filter(({ holder }) => holder.type === ORDER_LINE_HOLDER_TYPE)
      .flatMap(({ itemRef, lotRef }) =>
        sources.map(({ id: locationId }) => ({ locationId, itemRef, lotRef })),
      );
  }

  /**
   * Réserve chaque ligne perdue ailleurs, la plus ancienne d'abord, et rend le
   * nom de leur nouvelle source.
   */
  async reroute(
    lost: readonly LostOrderLine[],
    ground: ReroutingGround,
  ): Promise<readonly ReroutedOrderLine[]> {
    const sources = ground.sources.filter(({ id }) => !ground.shortAt.has(id));
    const offered = new OfferedPieces(sources, ground.balances);
    const routing = new FulfillmentRouting(
      sources.map(({ id }) => id),
      (sourceId, sku) => offered.of(sourceId, sku),
    );
    const outcomes: ReroutedOrderLine[] = [];
    for (const line of [...lost].sort(oldestFirst)) {
      const [served] = routing.plan([
        {
          ref: line.orderLineRef,
          pieces: line.reservations.map(({ itemRef, quantity }) => ({ sku: itemRef, quantity })),
        },
      ]).served;
      const target = sources.find(({ id }) => id === served?.sourceId) ?? null;
      if (target !== null) {
        await this.moveTo(target, line, offered);
      }
      await this.tell(line, target);
      outcomes.push({ orderLineRef: line.orderLineRef, destination: target?.name ?? null });
    }
    return outcomes;
  }

  private async moveTo(
    { id: locationId }: SellingSource,
    { orderLineRef, reservations }: LostOrderLine,
    offered: OfferedPieces,
  ): Promise<void> {
    for (const { itemRef, lotRef, quantity, ...lost } of [...reservations]
      .sort(byReservationLockOrder)
      .map((reservation) => reservation.toPersistence())) {
      const placed = StockReservation.place(
        {
          ...{ id: this.ids.next(), holder: orderLineHolder(orderLineRef), locationId },
          ...{ itemRef, lotRef, quantity, expiresAt: lost.expiresAt },
        },
        this.clock.now(),
      );
      if ((await this.reservations.place(placed, "web")) !== null) {
        throw new ReservationsMovedError(`la ligne de commande « ${orderLineRef} »`);
      }
      offered.take(locationId, itemRef, quantity);
    }
  }

  private tell(
    { orderLineRef, reservations }: LostOrderLine,
    target: SellingSource | null,
  ): Promise<void> {
    return this.announcer.announce({
      type: target === null ? REROUTING_FACTS.unserved : REROUTING_FACTS.rerouted,
      subjectType: ORDER_LINE_SUBJECT,
      subjectId: orderLineRef,
      payload: {
        subjectLabel: orderLineRef,
        originLocationId: reservations[0]?.locationId ?? "",
        ...(target === null ? {} : { destinationLocationId: target.id, destination: target.name }),
        lines: reservations.map(({ itemRef, quantity }) => ({ sku: itemRef, quantity })),
      },
    });
  }
}

function oldestFirst(a: LostOrderLine, b: LostOrderLine): number {
  const placedAt = ({ reservations }: LostOrderLine): number =>
    Math.min(...reservations.map((one) => one.toPersistence().placedAt.getTime()));
  return placedAt(a) - placedAt(b) || compareCodes(a.orderLineRef, b.orderLineRef);
}
