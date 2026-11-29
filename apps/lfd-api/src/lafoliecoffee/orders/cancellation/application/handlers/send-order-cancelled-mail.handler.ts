import { Injectable } from "@nestjs/common";

import { DEFAULT_MAIL_LOCALE } from "../../../../../mail/channels/templates/mail-locale.js";
import { Mail } from "../../../../../mail/channels/requests/mail.js";
import type { OrderCancelledMailData } from "../../../../../mail/channels/templates/b2b-mails.js";
import type { DurableDelivery } from "../../../../../platform/outbox/durable-event.js";
import {
  DurableHandler,
  type DurableSubscriber,
} from "../../../../../platform/outbox/durable-handler.js";
import { ORDER_CANCELLED, OrderCancelledEvent } from "../../domain/events/order-cancelled.event.js";
import {
  OrderRecipientReader,
  type OrderRecipient,
} from "../../../domain/ports/order-recipient.reader.js";
import { isCustomerNotified, OrderReader } from "../../../domain/ports/order.reader.js";
import { clientSheetOf } from "../../../domain/services/order-sheet.js";

/** Nom STABLE de l'abonné — clé de son reçu dans la boîte d'envoi. */
export const SEND_ORDER_CANCELLED_MAIL = "orders.send-order-cancelled-mail";

/**
 * **« Votre commande a été annulée »** — par l'équipe, par le client, ou par
 * un membre de sa société depuis le lot C6 (doc
 * `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.5, D9).
 *
 * Ni QR — une commande annulée ne se retire pas —, ni motif — il est interne.
 * Le corps dit ce qu'il advient de l'argent : rien à facturer (total nul), ou
 * rien de prélevé (carte non payée), ou — payée par carte (lot C4) — le
 * montant qui sera rendu sur la carte, dès l'annulation : la demande est
 * persistée et rejouée, la promesse est donc vraie même si Stripe hoquette.
 * Aucun second courriel au remboursement réussi (Q2). Et le bon rendu ou
 * refondu, s'il y en avait un — rien sur un bon échu (lot C3b).
 *
 * Un seul envoi : le fait n'est publié qu'au franchissement, et la clé
 * `order.cancelled:<orderId>` absorbe un rejeu de la boîte d'envoi.
 *
 * Aucun envoi quand le fait dit `notifyCustomer: false` — une annulation
 * constatée que l'équipe n'a pas choisi d'annoncer
 * (`plan-pointage-avant-facture.md`, § 29) ; un fait sans la clé se lit `true`.
 */
@Injectable()
@DurableHandler({ type: ORDER_CANCELLED, subscriber: SEND_ORDER_CANCELLED_MAIL })
export class SendOrderCancelledMail implements DurableSubscriber {
  constructor(
    private readonly orders: OrderReader,
    private readonly recipients: OrderRecipientReader,
    private readonly mail: Mail,
  ) {}

  async handle(delivery: DurableDelivery): Promise<void> {
    const event = OrderCancelledEvent.fromPayload(delivery.payload);
    if (!event.notifyCustomer) {
      return;
    }
    const owned = await this.orders.findById(event.orderId);
    if (owned === null) {
      return;
    }
    // Une commande offerte qui ne prévient pas le client : aucun e-mail
    // automatique (décidé par Hugo le 2026-11-23, `la-commande-offerte.md`, § 2.9).
    if (!isCustomerNotified(owned)) {
      return;
    }
    const recipient = await this.recipients.findById(owned.placedByUserId);
    // Un client sans adresse lisible ne fait pas échouer un abonné de fond :
    // l'annulation est écrite, c'est le courriel qui manque.
    if (recipient === null) {
      return;
    }
    await this.mail.send({
      to: recipient.email,
      template: "customer.order-cancelled",
      data: {
        sheet: clientSheetOf(owned.view, owned.billedCustomer, owned.buyerPhone, owned.revision),
        regime: event.regime,
        voucher:
          event.voucher === null
            ? null
            : { ...event.voucher, expiresAt: event.voucher.expiresAt.toISOString() },
        refund: event.refund,
        author: await this.authorOf(event, owned.view.customerLabel),
        locale: DEFAULT_MAIL_LOCALE,
      },
      idempotencyKey: `${ORDER_CANCELLED}:${event.orderId}`,
      subjects: [{ type: "order", id: event.orderId }],
    });
  }

  /**
   * Qui a annulé, pour la phrase d'ouverture (lot C6, C6.9) : l'équipe ; le
   * client lui-même (ou l'invité) ; ou un AUTRE membre de la société —
   * « Prénom N. » et la société, pour que celui qui a passé la commande sache
   * qui l'a défaite (Q-C6.3) ; ou un membre du compte PRINCIPAL sur la
   * commande d'un site — « Prénom N., du compte principal [enseigne] » (lot C1
   * des sous-comptes, §7.9). Le motif n'y figure jamais.
   */
  private async authorOf(
    event: OrderCancelledEvent,
    company: string,
  ): Promise<NonNullable<OrderCancelledMailData["author"]>> {
    const by = event.cancelledByUserId;
    if (event.cancelledByKind === "staff" || by === null) {
      return { kind: "team" };
    }
    if (by === event.placedByUserId) {
      return { kind: "self" };
    }
    const member = await this.recipients.findById(by);
    const principal = event.cancelledFromPrincipal;
    // Lot C1 des sous-comptes (§7.9) : le site apprend que c'est le compte
    // PRINCIPAL qui a annulé, pas un de ses propres membres.
    if (principal !== null) {
      return { kind: "principal", name: shortNameOf(member), principal: principal.name };
    }
    return { kind: "member", name: shortNameOf(member), company };
  }
}

/** « Prénom N. » — le prénom seul sans nom, « Un membre » sans fiche lisible. */
function shortNameOf(member: OrderRecipient | null): string {
  if (member === null || member.firstName.trim() === "") {
    return "Un membre de la société";
  }
  const initial = member.lastName?.trim().charAt(0) ?? "";
  return initial === "" ? member.firstName : `${member.firstName} ${initial.toUpperCase()}.`;
}
