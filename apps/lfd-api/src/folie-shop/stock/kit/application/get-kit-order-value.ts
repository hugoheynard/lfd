import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { SourceMovementsReader } from "../../ledger/domain/ports/source-movements.reader.js";
import { KitOrderNotFoundError } from "../domain/errors/kit-order-errors.js";
import { KIT_ORDER_SOURCE_TYPE } from "../domain/kit-facts.js";
import { KitOrderReader } from "../domain/ports/kit-order.reader.js";
import { kitOrderViews, type KitOrderView } from "./kit-order-view.js";

export class GetKitOrderValueQuery {
  constructor(readonly orderId: string) {}
}

/** Un assemblage et ce qu'il a valu, en positif, lu au registre. */
export interface KitOrderValueView extends Omit<KitOrderView, "lines"> {
  /** Ce que valent les kits : la somme de ses lignes, au millicentime. */
  readonly valueMillicents: bigint;
  readonly lines: readonly (KitOrderView["lines"][number] & {
    readonly valueMillicents: bigint;
  })[];
}

@QueryHandler(GetKitOrderValueQuery)
export class GetKitOrderValueHandler implements IQueryHandler<
  GetKitOrderValueQuery,
  KitOrderValueView
> {
  constructor(
    private readonly orders: KitOrderReader,
    private readonly movements: SourceMovementsReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ orderId }: GetKitOrderValueQuery): Promise<KitOrderValueView> {
    const order = await this.orders.one(orderId);
    const [view] = order === null ? [] : await kitOrderViews(this.catalogue, [order]);
    if (view === undefined) {
      throw new KitOrderNotFoundError(orderId);
    }
    const written = await this.movements.of({ type: KIT_ORDER_SOURCE_TYPE, id: orderId });
    const valueOf = (sku: string): bigint => {
      const sum = written
        .filter((leg) => leg.itemRef === sku)
        .reduce((total, leg) => total + leg.valueMillicents, 0n);
      return sum < 0n ? -sum : sum;
    };
    return {
      ...view,
      valueMillicents: valueOf(view.kitSku),
      lines: view.lines.map((line) => ({ ...line, valueMillicents: valueOf(line.sku) })),
    };
  }
}
