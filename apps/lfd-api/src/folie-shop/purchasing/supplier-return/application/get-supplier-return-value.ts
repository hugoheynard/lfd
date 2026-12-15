import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { CurrencyCode } from "../../shared/domain/currency-code.js";
import type {
  ReturnLineKey,
  SupplierReturnStatus,
} from "../domain/entities/supplier-return-state.js";
import { SupplierReturnNotFoundError } from "../domain/errors/supplier-return-errors.js";
import { SupplierReturnValueReader } from "../domain/ports/supplier-return-value.reader.js";
import type { SupplierCreditSnapshot } from "../domain/value-objects/supplier-credit.js";

export class GetSupplierReturnValueQuery {
  constructor(readonly returnId: string) {}
}

export interface ReturnLineValueView extends ReturnLineKey {
  readonly pieces: number;
  /** La valeur sortie, en millicentimes ; `null` tant que rien n'est parti. */
  readonly valueMillicents: bigint | null;
}

/** Ce qu'un retour a fait sortir, ce que le fournisseur a rendu, et l'écart. */
export interface SupplierReturnValueView {
  readonly returnId: string;
  readonly reference: string;
  readonly status: SupplierReturnStatus;
  readonly lines: readonly Labelled<ReturnLineValueView>[];
  readonly shippedMillicents: bigint;
  readonly credit: (SupplierCreditSnapshot & { readonly currencyExponent: number }) | null;
  /** Au signe de `CostVariance` (le stock) ; `null` tant que le retour n'est pas soldé. */
  readonly varianceMillicents: bigint | null;
}

/** La valeur d'un retour, sous `folie_shop_stock_value` (`plan-stock.md`, § 4.8) ; 404 s'il n'existe pas. */
@QueryHandler(GetSupplierReturnValueQuery)
export class GetSupplierReturnValueHandler implements IQueryHandler<
  GetSupplierReturnValueQuery,
  SupplierReturnValueView
> {
  constructor(
    private readonly reader: SupplierReturnValueReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ returnId }: GetSupplierReturnValueQuery): Promise<SupplierReturnValueView> {
    const snapshot = await this.reader.one(returnId);
    if (snapshot === null) {
      throw new SupplierReturnNotFoundError(returnId);
    }
    const { reference, status, settlement } = snapshot;
    const shipped = snapshot.lines.reduce((sum, line) => sum + (line.valueMillicents ?? 0n), 0n);
    const credit = settlement?.outcome === "credited" ? settlement.credit : null;
    const label = await articleLabeller(this.catalogue, snapshot.lines);
    return {
      ...{ returnId, reference, status },
      lines: snapshot.lines.map(({ sku, locationId, binId, pieces, valueMillicents }) =>
        label({ sku, locationId, binId, pieces, valueMillicents }),
      ),
      shippedMillicents: shipped,
      credit:
        credit === null
          ? null
          : { ...credit, currencyExponent: CurrencyCode.of(credit.currencyCode).exponent },
      varianceMillicents: settlement === null ? null : shipped - (credit?.valueMillicents ?? 0n),
    };
  }
}
