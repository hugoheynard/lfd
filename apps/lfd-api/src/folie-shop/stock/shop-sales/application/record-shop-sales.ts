import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import type { ReleasedHolder } from "../../surplus/application/surplus-reservations.js";
import { ShopSales } from "../domain/entities/shop-sales.js";
import { UnknownSoldSkuError } from "../domain/errors/shop-sales-errors.js";
import { SHOP_SALES_FACTS, SHOP_SALES_SUBJECT } from "../domain/shop-sales-facts.js";
import type { SoldPieces } from "../domain/services/sold-pieces.js";
import { ShopSalesRepository } from "../domain/ports/shop-sales.repository.js";
import { SalesDiscrepancies } from "./sales-discrepancies.js";
import { SalesSettlement } from "./sales-settlement.js";

export interface RecordShopSalesPayload {
  readonly locationId: string;
  readonly soldOn: string;
  readonly supplement: boolean;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
}

export class RecordShopSalesCommand {
  constructor(
    readonly payload: RecordShopSalesPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Un jour de caisse porte des centaines d'articles : la transaction grandit avec lui. */
const SALES_TIMEOUT_MS = 30_000;

/**
 * **Saisit les ventes d'une boutique** pour un jour, et rend l'identifiant du
 * lot (`plan-stock.md`, § 8). Les pièces sortent dans la limite du physique ;
 * ce qui dépasse ouvre un écart. Les promesses que le stock ne tient plus
 * sont relâchées. Un kit virtuel vendu sort ses composants (§ 7.5).
 *
 * @throws {ShopSalesAlreadyRecordedError} ce jour est saisi, et le lot ne se dit pas complément.
 */
@CommandHandler(RecordShopSalesCommand)
export class RecordShopSalesHandler implements ICommandHandler<RecordShopSalesCommand, string> {
  constructor(
    private readonly sales: ShopSalesRepository,
    private readonly locations: StockLocationRepository,
    private readonly variants: SellableVariantsReader,
    private readonly settlement: SalesSettlement,
    private readonly discrepancies: SalesDiscrepancies,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
    private readonly kits: VirtualKitsReader,
  ) {}

  execute({ payload, staffUserId, intentKey }: RecordShopSalesCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.shop-sales.record",
        subject: intentSubject("folie-shop-shop-sales", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            const id = await this.record(payload, staffUserId);
            await seal(id);
            return id;
          },
          { timeoutMs: SALES_TIMEOUT_MS },
        ),
    );
  }

  private async record(payload: RecordShopSalesPayload, by: string): Promise<string> {
    const shop = await requireLocation(this.locations, payload.locationId);
    const at = this.clock.now();
    const sales = ShopSales.record({
      ...{ id: this.ids.next(), shop, by, at },
      soldOn: payload.soldOn,
      today: instantToLocal(at).day,
      supplement: payload.supplement,
      lines: payload.lines,
      kits: await this.kits.among(payload.lines.map(({ sku }) => sku)),
    });
    await this.assertKnown(sales);
    const released = await this.settlement.settle(sales, shop.name);
    await this.sales.add(sales, shop.name);
    await this.discrepancies.raise(sales, shop.name);
    await this.journalRecorded(sales, shop.name, released);
    return sales.id;
  }

  /** Un SKU que le catalogue ignore est une faute de frappe, pas une vente. */
  private async assertKnown(sales: ShopSales): Promise<void> {
    const skus = sales.lines.map((line) => line.sku);
    const known = await this.variants.sellabilityOf(skus);
    const unknown = skus.filter((sku) => !known.has(sku));
    if (unknown.length > 0) {
      throw new UnknownSoldSkuError(unknown);
    }
  }

  private journalRecorded(
    sales: ShopSales,
    shopName: string,
    released: readonly ReleasedHolder[],
  ): Promise<void> {
    const { supplement } = sales.toPersistence();
    return this.journal.append({
      type: SHOP_SALES_FACTS.recorded,
      subjectType: SHOP_SALES_SUBJECT,
      subjectId: sales.id,
      payload: {
        subjectLabel: shopName,
        locationId: sales.locationId,
        soldOn: sales.soldOn,
        supplement,
        lines: sales.lines.map(({ components, ...line }) => ({
          ...pieces(line),
          ...(components.length === 0 ? {} : { components: components.map(pieces) }),
        })),
        released: released.map(({ type, id, name }) => ({
          ...{ holderType: type, holderId: id },
          holderName: name,
        })),
      },
    });
  }
}

/** Des pièces vendues, comme le journal les dit. */
function pieces({ sku, quantity, missing }: SoldPieces) {
  return { sku, quantity, missingPieces: missing };
}
