import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
  type Labeller,
} from "../../../catalogue/channels/index.js";
import {
  countedLines,
  currenciesOf,
  piecesOf,
  type ReceiptSnapshot,
  type ReceiptStatus,
} from "../domain/entities/receipt-state.js";
import { ReceiptNotFoundError } from "../domain/errors/receipt-errors.js";
import {
  ReceiptValuesReader,
  type OffOrderValue,
  type ReceiptLineValue,
  type ReceiptValues,
} from "../domain/ports/receipt-values.reader.js";
import { ReceiptReader } from "../domain/ports/receipt.reader.js";
import type { ExchangeRateSnapshot } from "../domain/value-objects/exchange-rate.js";

export class GetReceiptValueQuery {
  constructor(readonly id: string) {}
}

/** Une ligne reçue, son prix dans sa devise, et ce qu'elle a fait entrer. */
export interface ValuedLineView extends ReceiptLineValue {
  readonly orderReference: string;
  readonly sku: string;
  readonly currencyCode: string;
  readonly pieces: number;
}

/** Le change et la valeur d'une réception, sous le droit de la valeur. */
export interface ReceiptValueView {
  readonly id: string;
  readonly shipmentReference: string;
  readonly status: ReceiptStatus;
  /** Les devises des lignes, hors euro ; `rate` à `null` : taux à saisir. */
  readonly currencies: readonly {
    readonly code: string;
    readonly rate: ExchangeRateSnapshot | null;
  }[];
  /** `null` tant que la réception n'est pas validée. */
  readonly entered: {
    readonly lines: readonly Labelled<ValuedLineView>[];
    readonly offOrder: readonly Labelled<OffOrderValue>[];
    /** Les frais que rien ne pouvait porter. */
    readonly unallocatedMillicents: bigint;
    readonly totalMillicents: bigint;
  } | null;
}

/**
 * Le change et la valeur d'une réception (`plan-stock.md`, § 4.6, § 9.1) :
 * les taux à saisir avant la validation, ce qui est entré au stock après.
 */
@QueryHandler(GetReceiptValueQuery)
export class GetReceiptValueHandler implements IQueryHandler<
  GetReceiptValueQuery,
  ReceiptValueView
> {
  constructor(
    private readonly receipts: ReceiptReader,
    private readonly values: ReceiptValuesReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ id }: GetReceiptValueQuery): Promise<ReceiptValueView> {
    const state = await this.receipts.one(id);
    if (state === null) {
      throw new ReceiptNotFoundError(id);
    }
    const values = await this.values.valuesOf(id);
    const label = await articleLabeller(
      this.catalogue,
      values === null ? [] : [...countedLines(state), ...values.offOrder],
    );
    return {
      id,
      shipmentReference: state.shipmentReference,
      status: state.status,
      currencies: currenciesOf(state),
      entered: values === null ? null : enteredOf(state, values, label),
    };
  }
}

function enteredOf(
  state: ReceiptSnapshot,
  values: ReceiptValues,
  label: Labeller,
): ReceiptValueView["entered"] {
  const byLine = new Map(values.lines.map((value) => [value.lineId, value]));
  const lines = countedLines(state).flatMap((line) => {
    const value = byLine.get(line.id);
    const { orderReference, sku, currencyCode } = line;
    return value === undefined
      ? []
      : [label({ ...value, orderReference, sku, currencyCode, pieces: piecesOf(line) })];
  });
  const onLines = lines.reduce(
    (sum, line) => sum + line.goodsMillicents + line.landedMillicents,
    0n,
  );
  return {
    lines,
    offOrder: values.offOrder.map(label),
    unallocatedMillicents: values.unallocatedMillicents,
    totalMillicents: values.offOrder.reduce((sum, item) => sum + item.valueMillicents, onLines),
  };
}
