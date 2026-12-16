import type { IncomingStock } from "../../../channels/incoming-stock.reader.js";

/** Les pièces expédiées par transfert et pas encore réceptionnées, par destination. */
export abstract class TransfersInTransit {
  abstract carrying(skus: readonly string[]): Promise<readonly IncomingStock[]>;
}
