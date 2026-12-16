import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SellingSourcesReader } from "../../fulfillment/domain/ports/selling-sources.reader.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { NO_LOT } from "../../ledger/domain/stock-item-ref.js";
import { orderLineHolder } from "../../online-sale/domain/order-line.js";
import {
  ReceiptAllocationPolicy,
  type EnteredPieces,
  type ReceiptAllocation,
  type ReviewedReceipt,
} from "../../receipt/domain/ports/receipt-allocation.policy.js";
import { StockReservation } from "../../reservation/domain/entities/stock-reservation.js";
import { ReservedStock } from "../../reservation/domain/ports/reserved-stock.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { StockAnnouncer } from "../../shared/application/stock-announcer.js";
import { StockBell } from "../../shared/application/stock-bell.js";
import type { Preorder } from "../domain/entities/preorder.js";
import { PreorderServiceLostError } from "../domain/errors/preorder-errors.js";
import { PreorderBook } from "../domain/ports/preorder-book.js";
import { PreorderReader, type WaitingOrderLine } from "../domain/ports/preorder.reader.js";
import { PREORDER_FACTS, PREORDER_SUBJECT, preorderSubjectId } from "../domain/preorder-facts.js";
import { OverpromisedPreorders } from "./overpromised-preorders.js";
import { PreorderReleases } from "./preorder-releases.js";

/** La source des mouvements d'affectation : la réception qui sert. Une valeur écrite. */
export const PREORDER_SERVICE_SOURCE_TYPE = "preorder_service";

/** Une précommande servie : ce qu'elle a reçu, et jusqu'à quand la réservation tient. */
interface ServedPreorder {
  readonly preorder: Preorder;
  readonly pieces: number;
}

/**
 * **Les précommandes d'abord** (`plan-stock.md`, § 7.2) : dans la transaction
 * de la réception, les pièces bonnes passent de l'entrepôt à l'en-ligne et
 * deviennent la réservation de chaque ligne, par ordre d'arrivée. Rien ne
 * s'intercale entre leur entrée et leur affectation.
 *
 * Les verrous, après ceux de la réception (qui tient la valeur de ces articles
 * et les soldes de l'entrepôt) : les soldes de l'en-ligne, puis les
 * contingents, chacun dans l'ordre des SKU.
 */
@Injectable()
export class PreorderReceiptAllocation extends ReceiptAllocationPolicy {
  constructor(
    private readonly sources: SellingSourcesReader,
    private readonly preorders: PreorderReader,
    private readonly book: PreorderBook,
    private readonly releases: PreorderReleases,
    private readonly reserved: ReservedStock,
    private readonly reservations: StockReservationRepository,
    private readonly postings: StockPostings,
    private readonly overpromised: OverpromisedPreorders,
    private readonly announcer: StockAnnouncer,
    private readonly bell: StockBell,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  async allocate(entered: ReceiptAllocation): Promise<void> {
    const online = await this.sources.onlineHostedBy(entered.warehouseId);
    if (online === null) {
      return;
    }
    const items = [...entered.items].sort((a, b) => compareCodes(a.sku, b.sku));
    await this.reserved.lock(
      items.map(({ sku }) => ({ locationId: online.id, itemRef: sku, lotRef: NO_LOT })),
    );
    for (const item of items) {
      await this.serve(entered, online, item);
    }
  }

  /** Ce que la réception laisse sans pièces, une fois que les achats savent ce qui est arrivé. */
  override async review({ id, reference, warehouseId, skus }: ReviewedReceipt): Promise<void> {
    const signalled = new Set(
      (await this.overpromised.review(skus)).map(({ locationId, sku }) =>
        preorderSubjectId(locationId, sku),
      ),
    );
    for (const { locationId, sku, waiting, ...quota } of await this.preorders.open(skus)) {
      const told = signalled.has(preorderSubjectId(locationId, sku));
      if (quota.warehouseId === warehouseId && waiting.length > 0 && !told) {
        this.bell.preordersUnserved({ id, reference }, sku, waiting);
      }
    }
  }

  private async serve(
    { receiptId, warehouseId, binId }: ReceiptAllocation,
    online: { readonly id: string; readonly name: string },
    { sku, pieces }: EnteredPieces,
  ): Promise<void> {
    const quota = await this.book.hold(online.id, sku);
    if (quota === null) {
      return;
    }
    const { waiting } = await this.releases.settleDue(quota);
    const served: ServedPreorder[] = [];
    let left = pieces;
    for (const preorder of waiting) {
      const taken = left === 0 ? 0 : preorder.serve(left, this.clock.now());
      if (taken > 0) {
        left -= taken;
        served.push({ preorder, pieces: taken });
        await this.book.update(preorder);
      }
    }
    const total = pieces - left;
    if (total > 0) {
      quota.serve(total);
      await this.postings.post({ type: PREORDER_SERVICE_SOURCE_TYPE, id: receiptId }, [
        {
          ...{ kind: "move", reason: "allocate", itemRef: sku, quantity: total },
          from: { locationId: warehouseId, binId },
          to: { locationId: online.id, binId },
        },
      ]);
      await this.reserveAll(online.id, served);
    }
    await this.book.save(quota);
    if (total > 0) {
      await this.announce(receiptId, online, quota.cap, served, waiting);
    }
  }

  /** Les pièces servies deviennent la réservation de leur ligne, à la même échéance. */
  private async reserveAll(locationId: string, served: readonly ServedPreorder[]): Promise<void> {
    for (const { preorder, pieces } of served) {
      const { orderLineRef, sku: itemRef, expiresAt } = preorder;
      const reservation = StockReservation.place(
        {
          ...{ id: this.ids.next(), holder: orderLineHolder(orderLineRef), locationId },
          ...{ itemRef, quantity: pieces, expiresAt },
        },
        this.clock.now(),
      );
      if ((await this.reservations.place(reservation, "internal")) !== null) {
        throw new PreorderServiceLostError(itemRef);
      }
    }
  }

  private announce(
    receiptId: string,
    online: { readonly id: string; readonly name: string },
    cap: number,
    served: readonly ServedPreorder[],
    all: readonly Preorder[],
  ): Promise<void> {
    const sku = served[0]?.preorder.sku ?? "";
    const line = ({ orderLineRef, pieces }: WaitingOrderLine) => ({
      ...{ orderLineRef, quantity: pieces },
    });
    return this.announcer.announce({
      type: PREORDER_FACTS.served,
      subjectType: PREORDER_SUBJECT,
      subjectId: preorderSubjectId(online.id, sku),
      payload: {
        ...{ subjectLabel: sku, locationId: online.id, location: online.name, receiptId },
        preorderCap: cap,
        served: served.map(({ preorder, pieces }) =>
          line({ orderLineRef: preorder.orderLineRef, pieces }),
        ),
        waiting: all
          .filter(({ waiting }) => waiting > 0)
          .map(({ orderLineRef, waiting }) => line({ orderLineRef, pieces: waiting })),
      },
    });
  }
}
