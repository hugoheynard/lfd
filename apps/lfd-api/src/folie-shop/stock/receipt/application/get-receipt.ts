import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { ReceiptNotFoundError } from "../domain/errors/receipt-errors.js";
import { ReceiptReader } from "../domain/ports/receipt.reader.js";
import { receiptView, type ReceiptView } from "./receipt-view.js";

export class GetReceiptQuery {
  constructor(readonly id: string) {}
}

/** ReceiptView, chaque article nommé. */
export type NamedReceiptView = WithLabelled<ReceiptView, "lines" | "unexpected">;

/** Une réception : ses lignes, leur écart, et ce qui reste à traiter avant de valider. */
@QueryHandler(GetReceiptQuery)
export class GetReceiptHandler implements IQueryHandler<GetReceiptQuery, NamedReceiptView> {
  constructor(
    private readonly receipts: ReceiptReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ id }: GetReceiptQuery): Promise<NamedReceiptView> {
    const state = await this.receipts.one(id);
    if (state === null) {
      throw new ReceiptNotFoundError(id);
    }
    const view = receiptView(state);
    const label = await articleLabeller(this.catalogue, [...view.lines, ...view.unexpected]);
    return { ...view, lines: view.lines.map(label), unexpected: view.unexpected.map(label) };
  }
}
