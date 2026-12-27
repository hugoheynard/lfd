import {
  EventAccountSettlementRefusedError,
  EventBuyerNotOfCustomerError,
  EventDepositNotAllowedError,
  EventInHousePayerSettlementError,
  EventPayerNotInHouseError,
  EventPublicPayerLinkRefusedError,
  InvalidEventOrderTermsError,
} from "../errors/event-order-terms-errors.js";
import { EventDeposit, type EventDepositValue } from "./event-deposit.js";

/**
 * Comment l'événement se règle. Le `CHECK event_order_terms_settlement_known`
 * de la base admet exactement cette liste.
 */
export const EVENT_SETTLEMENTS = ["account", "link", "transfer", "in_house"] as const;
export type EventSettlement = (typeof EVENT_SETTLEMENTS)[number];

/** Les règlements où un acompte se convient ; le `CHECK` de l'acompte admet les mêmes. */
const DEPOSIT_SETTLEMENTS: ReadonlySet<EventSettlement> = new Set(["transfer", "link"]);

/** Le client tel que le commerce le sert au moment du geste. */
export interface EventCustomerStanding {
  readonly name: string;
  readonly buyers: readonly { readonly userId: string; readonly name: string }[];
  readonly settlesOnAccount: boolean;
  readonly payerIsPublic: boolean;
  readonly payerIsInHouse: boolean;
}

/** Ce que l'accord demande. */
export interface EventOrderAgreement {
  readonly companyId: string;
  readonly customer: EventCustomerStanding;
  readonly buyerUserId: string;
  readonly settlement: EventSettlement;
  readonly deposit: EventDepositValue | null;
}

/** L'état gardé, noms figés compris. */
export interface EventOrderTermsState {
  readonly companyId: string;
  readonly companyName: string;
  readonly buyerUserId: string;
  readonly buyerName: string;
  readonly settlement: EventSettlement;
  readonly deposit: EventDepositValue | null;
}

/**
 * **Le client et le règlement** d'un événement, communs à toutes ses commandes.
 * Immuable et posé d'un bloc : les deux se jugent ensemble, un client changé
 * pouvant interdire un règlement.
 */
export class EventOrderTerms implements EventOrderTermsState {
  private constructor(
    readonly companyId: string,
    readonly companyName: string,
    readonly buyerUserId: string,
    readonly buyerName: string,
    readonly settlement: EventSettlement,
    readonly deposit: EventDepositValue | null,
  ) {}

  /**
   * Convient des termes avec un client, tel que le commerce le sert à cet
   * instant ; les noms sont figés.
   *
   * @throws {EventBuyerNotOfCustomerError} l'acheteur n'est pas de ce client.
   * @throws {EventInHousePayerSettlementError} payeur maison, autre règlement que `in_house`.
   * @throws {EventPayerNotInHouseError} `in_house` pour un payeur qui n'est pas maison.
   * @throws {EventAccountSettlementRefusedError} `account` sans crédit.
   * @throws {EventPublicPayerLinkRefusedError} `link` pour un organisme public.
   * @throws {EventDepositNotAllowedError} un acompte hors du virement et du lien.
   */
  static agree(agreement: EventOrderAgreement): EventOrderTerms {
    const { customer, buyerUserId, settlement, deposit } = agreement;
    const buyer = customer.buyers.find((candidate) => candidate.userId === buyerUserId);
    if (buyer === undefined) {
      throw new EventBuyerNotOfCustomerError(customer.name);
    }
    assertSettlement(customer, settlement);
    if (deposit !== null && !DEPOSIT_SETTLEMENTS.has(settlement)) {
      throw new EventDepositNotAllowedError();
    }
    return EventOrderTerms.rehydrate({
      companyId: agreement.companyId,
      companyName: customer.name,
      buyerUserId,
      buyerName: buyer.name,
      settlement,
      deposit,
    });
  }

  /**
   * Relit des termes déjà convenus : la forme se revérifie, le règlement non —
   * le crédit du client a pu changer depuis.
   */
  static rehydrate(state: EventOrderTermsState): EventOrderTerms {
    return new EventOrderTerms(
      required(state.companyId, "le client"),
      required(state.companyName, "le nom du client"),
      required(state.buyerUserId, "l'acheteur"),
      required(state.buyerName, "le nom de l'acheteur"),
      state.settlement,
      state.deposit === null ? null : EventDeposit.of(state.deposit).value,
    );
  }
}

/**
 * La règle de la passation, plus le virement, ouvert à tout payeur qui n'est pas
 * maison ; jugée sur ce que le commerce dit du payeur.
 */
function assertSettlement(customer: EventCustomerStanding, settlement: EventSettlement): void {
  if (customer.payerIsInHouse) {
    if (settlement !== "in_house") {
      throw new EventInHousePayerSettlementError(customer.name);
    }
    return;
  }
  if (settlement === "in_house") {
    throw new EventPayerNotInHouseError(customer.name);
  }
  if (settlement === "account" && !customer.settlesOnAccount) {
    throw new EventAccountSettlementRefusedError(customer.name, customer.payerIsPublic);
  }
  if (settlement === "link" && customer.payerIsPublic) {
    throw new EventPublicPayerLinkRefusedError(customer.name);
  }
}

function required(value: string, what: string): string {
  const trimmed = value.trim();
  if (trimmed === "") {
    throw new InvalidEventOrderTermsError(`${what} manque`);
  }
  return trimmed;
}
