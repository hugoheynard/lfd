import {
  EventSupplierAccountNotInHouseError,
  EventSupplierAccountPendingError,
  EventSupplierBuyerNotOfAccountError,
} from "../errors/event-supplier-errors.js";

/** Le compte tel que le commerce le sert au moment du geste. */
export interface EventAccountStanding {
  readonly name: string;
  readonly isPending: boolean;
  readonly payerIsInHouse: boolean;
  readonly buyers: readonly { readonly userId: string; readonly name: string }[];
}

/** L'état gardé : identifiants opaques du commerce, noms figés. */
export interface EventSupplierAccountState {
  readonly companyId: string;
  readonly companyName: string;
  readonly buyerUserId: string;
  readonly buyerName: string;
}

/**
 * **Le compte maison** au nom duquel l'atelier sera commandé. Maison, parce que
 * ce que l'atelier fabrique pour un événement se facture hors de l'application :
 * un autre compte recevrait une seconde facture.
 */
export class EventSupplierAccount implements EventSupplierAccountState {
  private constructor(
    readonly companyId: string,
    readonly companyName: string,
    readonly buyerUserId: string,
    readonly buyerName: string,
  ) {}

  /**
   * @throws {EventSupplierAccountPendingError} le compte ne peut pas encore commander.
   * @throws {EventSupplierAccountNotInHouseError} son payeur serait facturé.
   * @throws {EventSupplierBuyerNotOfAccountError} l'acheteur n'est pas de ce compte.
   */
  static designate(
    companyId: string,
    buyerUserId: string,
    standing: EventAccountStanding,
  ): EventSupplierAccount {
    if (standing.isPending) {
      throw new EventSupplierAccountPendingError(standing.name);
    }
    if (!standing.payerIsInHouse) {
      throw new EventSupplierAccountNotInHouseError(standing.name);
    }
    const buyer = standing.buyers.find((candidate) => candidate.userId === buyerUserId);
    if (buyer === undefined) {
      throw new EventSupplierBuyerNotOfAccountError(standing.name);
    }
    return new EventSupplierAccount(companyId, standing.name, buyerUserId, buyer.name);
  }

  /** Relit un compte déjà désigné, sans rejuger ce que le commerce en dit aujourd'hui. */
  static rehydrate(state: EventSupplierAccountState): EventSupplierAccount {
    return new EventSupplierAccount(
      state.companyId,
      state.companyName,
      state.buyerUserId,
      state.buyerName,
    );
  }

  toState(): EventSupplierAccountState {
    const { companyId, companyName, buyerUserId, buyerName } = this;
    return { companyId, companyName, buyerUserId, buyerName };
  }
}
