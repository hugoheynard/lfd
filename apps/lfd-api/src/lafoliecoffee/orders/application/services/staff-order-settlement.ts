import type { AdminPlaceOrderPayload } from "@lfd/contracts";

import type {
  CardPayments,
  PreparedCardPayment,
} from "../../../../payment/channels/requests/index.js";
import type { Order } from "../../domain/entities/order.js";
import type { OrderGuardReader } from "../../domain/ports/order-guard.reader.js";
import type { OrderRecipientReader } from "../../domain/ports/order-recipient.reader.js";
import { isCounterEntry } from "../../domain/services/order-supply-rules.js";
import {
  NO_COUNTER_CEILING_CHECK,
  type CounterAccountCeilingCheck,
} from "./counter-account-ceiling-check.js";
import { orderCardLabel, orderCardPayer } from "./order-card-label.js";
import { ORDER_CARD_SUBJECT_TYPE, orderCardTag } from "./order-card-subject.js";
import type { ShelfCircuit } from "./shelf-circuit.service.js";
import { staffSettlementRefusal } from "./staff-settlement-refusal.js";

/** Ce que le règlement lit et prépare. */
export interface StaffOrderSettlementPorts {
  readonly guard: OrderGuardReader;
  readonly shelf: ShelfCircuit;
  readonly payments: CardPayments;
  /** Le client de la commande, nommé chez le prestataire (le-pointage-stripe.md, § 7). */
  readonly recipients: OrderRecipientReader;
  /** Le plafond d'un compte du comptoir (§ 3.3) ; absent, aucun plafond n'est jugé. */
  readonly ceiling?: Pick<CounterAccountCeilingCheck, "refusalFor">;
}

/**
 * Décide le règlement. `account` exige un crédit réellement accordé — sans quoi
 * un écran de back-office suffirait à en inventer un. `link` crée l'intention
 * Stripe, sauf sur un total nul où il n'y a rien à encaisser — et, sur la
 * vitrine, suit le réglage du pro sans crédit (Q7).
 */
export async function settleStaffOrder(
  ports: StaffOrderSettlementPorts,
  order: Order,
  payload: AdminPlaceOrderPayload,
  chargesCounterAccounts: boolean,
): Promise<PreparedCardPayment | null> {
  const { settlement, companyId } = payload;
  // Le prédicat que l'estimation partage (lot P2) : ici, il refuse.
  const refusal = await staffSettlementRefusal(
    { guard: ports.guard, shelf: ports.shelf },
    order,
    settlement,
    companyId,
    isCounterEntry(payload.entryOrigin, payload.entryShortcut),
    chargesCounterAccounts,
  );
  if (refusal !== null) {
    throw refusal;
  }
  const overCeiling = await (ports.ceiling ?? NO_COUNTER_CEILING_CHECK).refusalFor({
    companyId,
    settlement,
    counterAccountPath:
      isCounterEntry(payload.entryOrigin, payload.entryShortcut) && chargesCounterAccounts,
    totalCents: order.totalCents,
  });
  if (overCeiling !== null) {
    throw overCeiling;
  }
  // Le choix de l'équipe, gardé avant `deferPayment` : une vente au compte
  // ramenée à zéro par une remise reste une vente au compte.
  if (settlement !== "offered") {
    order.intendSettlement(settlement === "account" ? "account" : "card");
  }
  if (settlement === "account" || order.totalCents <= 0) {
    // Au compte, ou rien à encaisser : un lien de règlement à 0 € enverrait
    // le client sur une page qui n'a rien à lui demander.
    order.deferPayment();
    return null;
  }
  const { prepared } = await ports.payments.prepare(
    ORDER_CARD_SUBJECT_TYPE,
    order.totalCents,
    orderCardTag(companyId),
    orderCardLabel({
      channel: "staff",
      kind: "first",
      orderId: null,
      orderNumber: null,
      // Le client de la commande : c'est lui qui suit le lien de règlement.
      payer: await orderCardPayer(ports.recipients, payload.buyerUserId),
    }),
  );
  order.payByCard(prepared.providerRef);
  return prepared;
}
