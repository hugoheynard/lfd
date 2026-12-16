import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SourceMovementsReader } from "../../ledger/domain/ports/source-movements.reader.js";
import { CUSTOMER_RETURN_SOURCE_TYPE } from "../domain/customer-return-facts.js";
import { CustomerReturnNotFoundError } from "../domain/errors/customer-return-errors.js";
import { CustomerReturnReader } from "../domain/ports/customer-return.reader.js";

export class GetCustomerReturnValueQuery {
  constructor(readonly returnId: string) {}
}

/** Ce qu'un retour a fait rentrer, en valeur, lu au registre. */
export interface CustomerReturnValueView {
  readonly id: string;
  readonly reference: string;
  /** La somme de ses lignes, au millicentime. */
  readonly valueMillicents: bigint;
  /** Par article et par emplacement ; une pièce perdue n'y est pas. */
  readonly lines: readonly {
    readonly sku: string;
    readonly locationId: string;
    readonly quantity: number;
    readonly valueMillicents: bigint;
  }[];
}

@QueryHandler(GetCustomerReturnValueQuery)
export class GetCustomerReturnValueHandler implements IQueryHandler<
  GetCustomerReturnValueQuery,
  CustomerReturnValueView
> {
  constructor(
    private readonly returns: CustomerReturnReader,
    private readonly movements: SourceMovementsReader,
  ) {}

  async execute({ returnId }: GetCustomerReturnValueQuery): Promise<CustomerReturnValueView> {
    const found = await this.returns.one(returnId);
    if (found === null) {
      throw new CustomerReturnNotFoundError(returnId);
    }
    const written = await this.movements.of({ type: CUSTOMER_RETURN_SOURCE_TYPE, id: returnId });
    return {
      ...{ id: found.id, reference: found.reference },
      valueMillicents: written.reduce((sum, leg) => sum + leg.valueMillicents, 0n),
      lines: written.map(({ itemRef, locationId, delta, valueMillicents }) => ({
        ...{ sku: itemRef, locationId, quantity: delta, valueMillicents },
      })),
    };
  }
}
