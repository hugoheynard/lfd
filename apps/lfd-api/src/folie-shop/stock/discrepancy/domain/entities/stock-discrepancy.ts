import { DiscrepancyClosedError } from "../errors/discrepancy-errors.js";

/** Des pièces vendues que le système croyait absentes, et le lot de ventes qui le dit. */
export interface DiscrepancyOrigin {
  readonly shopSalesId: string;
  readonly pieces: number;
  readonly at: Date;
}

/** L'écart à plat. */
export interface DiscrepancySnapshot {
  readonly id: string;
  readonly locationId: string;
  readonly sku: string;
  readonly origins: readonly DiscrepancyOrigin[];
  readonly openedAt: Date;
  readonly closedAt: Date | null;
  readonly closedByCountId: string | null;
}

/**
 * **Un écart ouvert** (`plan-stock.md`, § 8) : la caisse d'une boutique a
 * vendu des pièces que le système n'y avait pas. Il n'écrit aucun mouvement :
 * il attend l'inventaire qui dira ce qu'il y a vraiment. Un article n'en a
 * qu'un d'ouvert par boutique, que les ventes suivantes augmentent.
 */
export class StockDiscrepancy {
  private readonly added: DiscrepancyOrigin[] = [];

  private constructor(private state: DiscrepancySnapshot) {}

  static open(
    input: { readonly id: string; readonly locationId: string; readonly sku: string },
    origin: DiscrepancyOrigin,
  ): StockDiscrepancy {
    const opened = new StockDiscrepancy({
      ...input,
      origins: [],
      openedAt: origin.at,
      closedAt: null,
      closedByCountId: null,
    });
    opened.increase(origin);
    return opened;
  }

  static rehydrate(snapshot: DiscrepancySnapshot): StockDiscrepancy {
    return new StockDiscrepancy(snapshot);
  }

  get id(): string {
    return this.state.id;
  }
  get locationId(): string {
    return this.state.locationId;
  }
  get sku(): string {
    return this.state.sku;
  }
  get pieces(): number {
    return this.state.origins.reduce((sum, origin) => sum + origin.pieces, 0);
  }
  /** La dernière vente qui l'a creusé : un comptage plus ancien ne le ferme pas. */
  get lastRaisedAt(): Date {
    return this.state.origins.reduce(
      (latest, { at }) => (at > latest ? at : latest),
      this.state.openedAt,
    );
  }

  /** @throws {DiscrepancyClosedError} */
  increase(origin: DiscrepancyOrigin): void {
    this.assertOpen();
    this.state = { ...this.state, origins: [...this.state.origins, origin] };
    this.added.push(origin);
  }

  /** @throws {DiscrepancyClosedError} */
  close(countId: string, at: Date): void {
    this.assertOpen();
    this.state = { ...this.state, closedAt: at, closedByCountId: countId };
  }

  toPersistence(): DiscrepancySnapshot {
    return this.state;
  }

  /** Les origines de ce geste, à écrire une fois. */
  get newOrigins(): readonly DiscrepancyOrigin[] {
    return this.added;
  }

  private assertOpen(): void {
    if (this.state.closedAt !== null) {
      throw new DiscrepancyClosedError(this.sku);
    }
  }
}
