import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { CustomerReturnReader } from "../domain/ports/customer-return.reader.js";
import { customerReturnViews, type CustomerReturnView } from "./customer-return-view.js";

const LISTED_MAX = 200;

export class ListCustomerReturnsQuery {
  constructor(readonly orderLineRef: string | null) {}
}

/** Les derniers retours clients, ou ceux d'une ligne de commande. */
@QueryHandler(ListCustomerReturnsQuery)
export class ListCustomerReturnsHandler implements IQueryHandler<
  ListCustomerReturnsQuery,
  readonly CustomerReturnView[]
> {
  constructor(
    private readonly returns: CustomerReturnReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({
    orderLineRef,
  }: ListCustomerReturnsQuery): Promise<readonly CustomerReturnView[]> {
    const found = await this.returns.list({
      limit: LISTED_MAX,
      orderLineRef: orderLineRef ?? undefined,
    });
    return customerReturnViews(this.catalogue, found);
  }
}
