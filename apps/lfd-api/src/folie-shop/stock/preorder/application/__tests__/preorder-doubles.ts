import { AmbientAfterCommit } from "../../../../../platform/database/after-commit.js";
import { BackgroundWork } from "../../../../../platform/events/background-work.js";
import { SellableVariantsReader, type Sellability } from "../../../../catalogue/channels/index.js";
import {
  IncomingSupplyReader,
  type IncomingSupply,
} from "../../../../purchasing/channels/index.js";
import { InMemoryVirtualKits } from "../../../channels/__tests__/in-memory-virtual-kits.js";
import { OrderLinePromises } from "../../../online-sale/application/order-line-promises.js";
import {
  InMemoryOrderLineSales,
  SilentGestureLock,
} from "../../../online-sale/application/__tests__/online-sale-doubles.js";
import { statementWorld } from "../../../surplus/application/__tests__/statement-doubles.js";
import { PreorderQuota, type PreorderQuotaSnapshot } from "../../domain/entities/preorder-quota.js";
import { Preorder, type PreorderSnapshot } from "../../domain/entities/preorder.js";
import { PreorderBook } from "../../domain/ports/preorder-book.js";
import {
  PreorderReader,
  type OpenPreorderQuota,
  type PreorderPlacesLeft,
} from "../../domain/ports/preorder.reader.js";
import { OverpromisedPreorders } from "../overpromised-preorders.js";
import { PreorderReceiptAllocation } from "../preorder-receipt-allocation.js";
import { PreorderReleases } from "../preorder-releases.js";

/** Les contingents et les précommandes en mémoire : un agrégat neuf à chaque lecture. */
export class InMemoryPreorderBook extends PreorderBook {
  readonly quotas = new Map<string, PreorderQuotaSnapshot>();
  readonly preorders = new Map<string, PreorderSnapshot>();
  /** L'ordre dans lequel les contingents ont été verrouillés. */
  readonly held: string[] = [];

  hold(locationId: string, sku: string): Promise<PreorderQuota | null> {
    this.held.push(sku);
    const row = this.quotas.get(`${locationId}|${sku}`);
    return Promise.resolve(row === undefined ? null : PreorderQuota.rehydrate(row));
  }

  save(quota: PreorderQuota): Promise<void> {
    this.quotas.set(`${quota.locationId}|${quota.sku}`, quota.toPersistence());
    return Promise.resolve();
  }

  waitingAt(locationId: string, sku: string): Promise<readonly Preorder[]> {
    return Promise.resolve(
      this.live().filter((one) => one.locationId === locationId && one.sku === sku),
    );
  }

  waitingFor(orderLineRef: string): Promise<Preorder | null> {
    return Promise.resolve(this.live().find((one) => one.orderLineRef === orderLineRef) ?? null);
  }

  add(preorder: Preorder): Promise<void> {
    this.preorders.set(preorder.id, preorder.toPersistence());
    return Promise.resolve();
  }

  update(preorder: Preorder): Promise<void> {
    return this.add(preorder);
  }

  live(): readonly Preorder[] {
    return [...this.preorders.values()]
      .filter((row) => row.state === "live")
      .sort((a, b) => a.placedAt.getTime() - b.placedAt.getTime())
      .map((row) => Preorder.rehydrate(row));
  }
}

/** Les lectures, calculées sur le livre doublé : l'entrepôt `w` héberge tout. */
export class CalculatedPreorders extends PreorderReader {
  constructor(private readonly book: InMemoryPreorderBook) {
    super();
  }

  async placesLeft(skus: readonly string[]): Promise<readonly PreorderPlacesLeft[]> {
    return (await this.open(skus)).map(({ locationId, sku, cap, waiting }) => ({
      ...{ locationId, sku },
      left: cap - waiting.reduce((sum, { pieces }) => sum + pieces, 0),
    }));
  }

  open(skus?: readonly string[]): Promise<readonly OpenPreorderQuota[]> {
    return Promise.resolve(
      [...this.book.quotas.values()]
        .filter(({ cap, sku }) => cap > 0 && (skus === undefined || skus.includes(sku)))
        .map(({ locationId, sku, cap }) => ({
          ...{ locationId, locationName: "En ligne", sku, cap },
          ...{ warehouseId: "w", warehouseName: "Entrepôt de Lyon" },
          waiting: this.book
            .live()
            .filter((one) => one.sku === sku && one.locationId === locationId)
            .map(({ orderLineRef, waiting }) => ({ orderLineRef, pieces: waiting })),
        })),
    );
  }

  due(now: Date) {
    const due = this.book.live().filter((one) => one.isDue(now));
    return Promise.resolve(due.map(({ locationId, sku }) => ({ locationId, sku })));
  }
}

/** Ce qui arrive, réglé par le test : des pièces par entrepôt. */
export class SettableSupply extends IncomingSupplyReader {
  readonly pieces = new Map<string, number>();

  set(sku: string, pieces: number, warehouseId = "w"): void {
    this.pieces.set(`${warehouseId}|${sku}`, pieces);
  }

  incomingOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly IncomingSupply[]>> {
    return Promise.resolve(
      new Map(
        skus.map((sku) => [
          sku,
          [...this.pieces]
            .filter(([key]) => key.endsWith(`|${sku}`))
            .map(([key, pieces]) => ({
              ...{ sku, warehouseId: key.split("|")[0] ?? "", pieces, expectedOn: "2000-01-01" },
              source: { kind: "order" as const, id: "po-1", reference: "PO-1" },
            })),
        ]),
      ),
    );
  }
}

/** Un catalogue où tout se vend, sauf l'article arrêté `OLD`. */
class Catalogue extends SellableVariantsReader {
  sellabilityOf(skus: readonly string[]): Promise<ReadonlyMap<string, Sellability>> {
    return Promise.resolve(
      new Map(
        skus.map((sku) => [
          sku,
          { active: sku !== "OLD", productPublished: true, sellable: sku !== "OLD" },
        ]),
      ),
    );
  }
}

/** Le monde des constats, et l'en-ligne `o` de l'entrepôt `w` ouvert en précommande. */
export function preorderWorld() {
  const stock = statementWorld();
  const { reservations, reserved, postings, bell, clock, ids, sources, announcer } = stock;
  const book = new InMemoryPreorderBook();
  const readings = new CalculatedPreorders(book);
  const supply = new SettableSupply();
  const work = new BackgroundWork();
  const releases = new PreorderReleases(book, clock);
  const overpromised = new OverpromisedPreorders(
    ...([readings, supply, bell, new AmbientAfterCommit(), work, clock] as const),
  );
  const sales = new InMemoryOrderLineSales();
  const lock = new SilentGestureLock();
  let rank = 0;
  return {
    ...{ ...stock, book, readings, supply, releases, overpromised, sales, lock, work },
    ...{ catalogue: new Catalogue(), kits: new InMemoryVirtualKits() },
    promises: new OrderLinePromises(
      ...([lock, stock.values, reserved, reservations, book, releases, sales, clock] as const),
    ),
    policy: new PreorderReceiptAllocation(
      ...([sources, readings, book, releases, reserved, reservations] as const),
      ...([postings, overpromised, announcer, bell, ids, clock] as const),
    ),
    /** Un contingent, sans passer par son ouverture. */
    open: (sku: string, cap: number, reservedPieces = 0): void => {
      book.quotas.set(`o|${sku}`, { locationId: "o", sku, cap, reserved: reservedPieces });
    },
    /** Une précommande ; chacune est plus récente que la précédente. Son contingent monte avec elle. */
    preorder: (
      orderLineRef: string,
      sku: string,
      quantity: number,
      expiresAt: Date | null = null,
    ): void => {
      rank += 1;
      const placedAt = new Date((rank - 1_000) * 60_000);
      const preorder = Preorder.place(
        { id: `p${String(rank)}`, orderLineRef, locationId: "o", sku, quantity, expiresAt },
        placedAt,
      );
      book.preorders.set(preorder.id, preorder.toPersistence());
      const row = book.quotas.get(`o|${sku}`);
      if (row !== undefined) {
        book.quotas.set(`o|${sku}`, { ...row, reserved: row.reserved + quantity });
      }
    },
  };
}
