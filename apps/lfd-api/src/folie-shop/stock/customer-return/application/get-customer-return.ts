import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { CustomerReturnNotFoundError } from "../domain/errors/customer-return-errors.js";
import { CustomerReturnReader } from "../domain/ports/customer-return.reader.js";
import { customerReturnViews, type CustomerReturnView } from "./customer-return-view.js";

export class GetCustomerReturnQuery {
  constructor(readonly returnId: string) {}
}

/** Un retour client ; 404 s'il n'existe pas. */
@QueryHandler(GetCustomerReturnQuery)
export class GetCustomerReturnHandler implements IQueryHandler<
  GetCustomerReturnQuery,
  CustomerReturnView
> {
  constructor(
    private readonly returns: CustomerReturnReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ returnId }: GetCustomerReturnQuery): Promise<CustomerReturnView> {
    const found = await this.returns.one(returnId);
    const [view] = found === null ? [] : await customerReturnViews(this.catalogue, [found]);
    if (view === undefined) {
      throw new CustomerReturnNotFoundError(returnId);
    }
    return view;
  }
}
