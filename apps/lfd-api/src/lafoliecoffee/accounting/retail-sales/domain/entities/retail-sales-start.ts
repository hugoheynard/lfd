import {
  RetailSalesStartInThePastError,
  RetailSalesStartLockedError,
  RetailSalesStartNeedsLedgerExportError,
} from "../errors/retail-sales-start-errors.js";

export interface RetailSalesStartState {
  readonly legalEntityId: string;
  /** `AAAA-MM-JJ` ; `null` : rien ne s'enregistre. */
  readonly startsOn: string | null;
}

/** Ce que la règle lit au moment du geste. */
export interface StartCircumstances {
  readonly entityName: string;
  /** Le jour du geste, à Paris. */
  readonly today: string;
  readonly hasSale: boolean;
  readonly hasLedgerExport: boolean;
}

/**
 * **La date de départ des ventes d'une société** — avant elle, le cabinet a pu
 * les compter autrement ; à partir d'elle, elles s'enregistrent. Vide, elle
 * arrête tout ; elle se fige à la première vente.
 */
export class RetailSalesStart {
  private constructor(private state: RetailSalesStartState) {}

  /** Une société qui n'a jamais posé de date. */
  static unset(legalEntityId: string): RetailSalesStart {
    return new RetailSalesStart({ legalEntityId, startsOn: null });
  }

  static fromState(state: RetailSalesStartState): RetailSalesStart {
    return new RetailSalesStart(state);
  }

  toState(): RetailSalesStartState {
    return this.state;
  }

  get startsOn(): string | null {
    return this.state.startsOn;
  }

  /** La commande passée ce jour-là compte-t-elle ? */
  covers(placedOn: string): boolean {
    return this.state.startsOn !== null && placedOn >= this.state.startsOn;
  }

  /**
   * Pose, change ou retire (`null`) la date.
   *
   * @returns `false` : c'est déjà celle-là, rien ne change.
   * @throws {RetailSalesStartLockedError}
   * @throws {RetailSalesStartNeedsLedgerExportError}
   * @throws {RetailSalesStartInThePastError}
   */
  moveTo(startsOn: string | null, circumstances: StartCircumstances): boolean {
    if (startsOn === this.state.startsOn) {
      return false;
    }
    if (circumstances.hasSale) {
      throw new RetailSalesStartLockedError(circumstances.entityName);
    }
    if (startsOn !== null) {
      if (!circumstances.hasLedgerExport) {
        throw new RetailSalesStartNeedsLedgerExportError(circumstances.entityName);
      }
      if (startsOn < circumstances.today) {
        throw new RetailSalesStartInThePastError(startsOn, circumstances.today);
      }
    }
    this.state = { ...this.state, startsOn };
    return true;
  }
}
