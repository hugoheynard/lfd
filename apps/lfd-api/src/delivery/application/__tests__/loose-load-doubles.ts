import { LooseLoadOrdersReader } from "../../channels/commerce/index.js";

/** Le commerce, figé : les commandes sur stock, qui partent en vrac. Aucune par défaut. */
export class FixedLooseLoadOrders extends LooseLoadOrdersReader {
  readonly asked: (readonly string[])[] = [];
  private readonly loose: ReadonlySet<string>;

  constructor(...looseOrderIds: readonly string[]) {
    super();
    this.loose = new Set(looseOrderIds);
  }

  looseAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    this.asked.push(orderIds);
    return Promise.resolve(new Set(orderIds.filter((orderId) => this.loose.has(orderId))));
  }
}
