import { Injectable } from "@nestjs/common";

import { OrderEngagementReader } from "../../../orders/supplement/domain/ports/order-engagement.reader.js";
import { OrderBillingCloser } from "./order-billing-closer.js";

/**
 * L'adaptateur de {@link OrderEngagementReader} : la règle même du solde
 * (`OrderBillingCloser.isEngaged`), exposée aux commandes sans être recopiée.
 */
@Injectable()
export class OrderEngagementAnswer extends OrderEngagementReader {
  constructor(private readonly billing: OrderBillingCloser) {
    super();
  }

  isEngaged(orderId: string): Promise<boolean> {
    return this.billing.isEngaged(orderId);
  }
}
