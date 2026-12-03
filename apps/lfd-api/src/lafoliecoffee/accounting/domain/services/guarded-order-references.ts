import type { InvoiceOrderReference } from "../../../../invoicing/invoice/domain/entities/invoice.types.js";
import {
  orderDeliveryBlockers,
  orderSettlementBlockers,
  type InvoiceIssuanceBlocker,
  type InvoiceOrderFacts,
} from "./invoice-issuance-blockers.js";
import { orderPointageBlockers } from "./order-pointage-blocker.js";
import { orderProposalBlockers } from "./order-proposal-blocker.js";

/**
 * **Les gardes de bons, jugées une fois, avant toute demande de facture**
 * (`documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 3.3).
 *
 * Une demande de facture ne prend pas des bons, elle prend des
 * `GuardedOrderReferences`, que seul {@link guardOrders} fabrique : un
 * émetteur qui n'a pas jugé ses bons ne compile pas. Chaque chemin garde
 * exactement ce qu'il juge — les bons au compte (facture du mois, devis de
 * période) leurs quatre gardes, la facture carte la date de livraison seule.
 * Les faits d'un chemin sont tous obligatoires : un producteur écrit `false`
 * ou `null`, jamais rien.
 */

/** Ce que les bons au compte disent d'eux-mêmes, en plus de ce qu'ils citent. */
export interface AccountOrderGuardFacts {
  /** Remis mais pas soldé : la facture ne sait pas ce qu'il doit. */
  readonly unsettled: boolean;
  /** Tenu d'être pointé, et pas pointé. */
  readonly notPointed: boolean;
  /** Un rattrapage d'argent proposé attend sa validation depuis cet instant ; `null` : aucun. */
  readonly adjustmentPendingSince: Date | null;
}

/** La facture carte ne juge que la date de livraison, que la pièce citée porte déjà. */
export type CardOrderGuardFacts = Readonly<Record<never, never>>;

/**
 * Un bon cité : la pièce que la facture imprime, et la commande qu'elle
 * désigne — l'identifiant ne quitte pas l'application, qui le range dans
 * `invoice_order` au rang de la pièce (`plan-bloc-invoicing.md`, § 3.5).
 */
export type CitedOrder = InvoiceOrderReference & { readonly orderId: string };

/** Un bon à garder : ce que la facture citera, et ce que ses gardes lisent. */
export interface OrderToGuard<F> {
  readonly cited: CitedOrder;
  readonly facts: F;
}

/** Une garde : des bons, leurs manques nommés. */
export type OrderGuard<F> = (
  orders: readonly (InvoiceOrderFacts & F)[],
) => readonly InvoiceIssuanceBlocker[];

/** Le chemin des bons au compte : livré, soldé, pointé, sans rattrapage en attente. */
export const ACCOUNT_ORDER_GUARDS: readonly OrderGuard<AccountOrderGuardFacts>[] = [
  orderDeliveryBlockers,
  orderSettlementBlockers,
  orderPointageBlockers,
  orderProposalBlockers,
];

/** Le chemin de la facture carte : livré seulement. */
export const CARD_ORDER_GUARDS: readonly OrderGuard<CardOrderGuardFacts>[] = [
  orderDeliveryBlockers,
];

/** Des pièces citées dont les gardes ont été jugées, et ce qu'elles ont refusé. */
export class GuardedOrderReferences {
  private constructor(
    readonly cited: readonly CitedOrder[],
    readonly blockers: readonly InvoiceIssuanceBlocker[],
  ) {}

  /** Les pièces citées, au rang de leur bon, sans la commande. */
  get references(): readonly InvoiceOrderReference[] {
    return this.cited.map(referenceOf);
  }

  /**
   * Juge les bons par les gardes de leur chemin, dans l'ordre, et rend les
   * pièces à citer avec les manques — que l'émission dit avec ceux du
   * vendeur et de l'acheteur, tous ensemble.
   */
  static guard<F>(
    orders: readonly OrderToGuard<F>[],
    guards: readonly OrderGuard<F>[],
  ): GuardedOrderReferences {
    const facts = orders.map((order) => ({
      reference: order.cited.reference,
      receivedOn: order.cited.receivedOn,
      ...order.facts,
    }));
    return new GuardedOrderReferences(
      orders.map((order) => order.cited),
      guards.flatMap((guard) => guard(facts)),
    );
  }
}

/** Juge des bons par les gardes de leur chemin : {@link GuardedOrderReferences.guard}. */
export function guardOrders<F>(
  orders: readonly OrderToGuard<F>[],
  guards: readonly OrderGuard<F>[],
): GuardedOrderReferences {
  return GuardedOrderReferences.guard(orders, guards);
}

/** La pièce citée d'un bon : tout sauf l'identifiant de sa commande. */
export function referenceOf(cited: CitedOrder): InvoiceOrderReference {
  const { orderId: _orderId, ...reference } = cited;
  return reference;
}
