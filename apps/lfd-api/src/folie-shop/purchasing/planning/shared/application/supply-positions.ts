import { Injectable } from "@nestjs/common";

import { IncomingStockReader, StockOnHandReader } from "../../../../stock/channels/index.js";
import { DraftedPiecesReader } from "../domain/ports/drafted-pieces.reader.js";

/** Les pièces d'un article que la société a, ou attend, chacune comptée une seule fois. */
export interface SupplyPosition {
  /** Présentes et pas promises : entrepôts, boutiques, en-ligne. */
  readonly available: number;
  /** Commandées, en conteneur ou en transfert. */
  readonly incoming: number;
  /** Dans un brouillon de commande fournisseur : pas encore commandées, déjà prévues. */
  readonly drafted: number;
}

const NOTHING: SupplyPosition = { available: 0, incoming: 0, drafted: 0 };
/** L'abîmé ne se vend pas ; ce qui est en transit compte déjà dans l'à venir. */
const NOT_SELLABLE: ReadonlySet<string> = new Set(["quarantine", "transit"]);

/** **Ce que la société a et attend**, par lot de SKU, en trois lectures. */
@Injectable()
export class SupplyPositions {
  constructor(
    private readonly onHand: StockOnHandReader,
    private readonly incoming: IncomingStockReader,
    private readonly drafts: DraftedPiecesReader,
  ) {}

  async of(skus: readonly string[]): Promise<(sku: string) => SupplyPosition> {
    if (skus.length === 0) {
      return () => NOTHING;
    }
    const [held, coming, drafted] = await Promise.all([
      this.onHand.onHandOf(skus),
      this.incoming.incomingOf(skus),
      this.drafts.draftedOf(skus),
    ]);
    return (sku) => ({
      available: (held.get(sku) ?? [])
        .filter(({ locationKind }) => !NOT_SELLABLE.has(locationKind))
        .reduce((sum, { available }) => sum + available, 0),
      incoming: (coming.get(sku) ?? []).reduce((sum, { pieces }) => sum + pieces, 0),
      drafted: drafted.get(sku) ?? 0,
    });
  }
}
