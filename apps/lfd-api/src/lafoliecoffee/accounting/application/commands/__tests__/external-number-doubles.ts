import { OrderExternalNumbersReader } from "../../../domain/ports/order-external-numbers.reader.js";
import type { FakeMonthlyReader } from "./monthly-invoice-doubles.js";

/**
 * La référence de commande du client que les bons portent MAINTENANT (X12) :
 * par défaut celle de `FakeMonthlyReader.orders` ; `corrected` simule une
 * correction passée entre la préparation et le verrou (`null` : effacée).
 */
export class CurrentExternalNumbers extends OrderExternalNumbersReader {
  readonly corrected = new Map<string, string | null>();
  /** Les bons relus, dans l'ordre des appels — pour voir que la relecture a lieu. */
  readonly asked: (readonly string[])[] = [];

  constructor(private readonly reader: FakeMonthlyReader) {
    super();
  }

  externalNumbersOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    this.asked.push([...orderIds]);
    const byId = new Map(this.reader.orders.map((order) => [order.orderId, order]));
    return Promise.resolve(
      new Map(
        orderIds.flatMap((id) => {
          const order = byId.get(id);
          if (order === undefined) {
            return [];
          }
          const corrected = this.corrected.get(id);
          return [[id, corrected === undefined ? (order.externalOrderNumber ?? null) : corrected]];
        }),
      ),
    );
  }
}
