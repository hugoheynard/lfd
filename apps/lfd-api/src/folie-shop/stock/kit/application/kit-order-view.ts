import {
  articleLabeller,
  type Labelled,
  type VariantClassificationReader,
} from "../../../catalogue/channels/index.js";
import type { KitComponent } from "../domain/entities/kit-recipe.js";
import type { KitOrderDetail } from "../domain/ports/kit-order.reader.js";

/** Un assemblage, le kit et ses composants nommés. */
export interface KitOrderView extends Omit<KitOrderDetail, "lines"> {
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: Labelled<KitComponent>["article"];
  readonly lines: readonly Labelled<KitComponent>[];
}

/** Nomme des assemblages en une lecture du catalogue. */
export async function kitOrderViews(
  catalogue: VariantClassificationReader,
  orders: readonly KitOrderDetail[],
): Promise<readonly KitOrderView[]> {
  const label = await articleLabeller(
    catalogue,
    orders.flatMap(({ kitSku, lines }) => [{ sku: kitSku }, ...lines]),
  );
  return orders.map((order) => ({
    ...order,
    article: label({ sku: order.kitSku }).article,
    lines: order.lines.map(label),
  }));
}
