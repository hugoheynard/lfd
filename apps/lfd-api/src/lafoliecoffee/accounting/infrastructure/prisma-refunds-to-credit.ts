import { Injectable } from "@nestjs/common";

import { CardSettlementReader } from "../../../payment/channels/requests/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { orderCardSubject } from "../../orders/application/services/order-card-subject.js";
import {
  RefundCreditLinks,
  RefundsToCreditReader,
  type CreditableRefund,
  type RetailRefund,
} from "../domain/ports/refunds-to-credit.js";
import type { RetailSale } from "../retail-sales/domain/entities/retail-sale.js";
import { RetailSaleRepository } from "../retail-sales/domain/ports/retail-sale.repository.js";
import { vatBreakdownOfSale } from "../retail-sales/domain/services/retail-invoice-vat.js";

/**
 * Les remboursements réussis d'une commande (plan
 * `documentation/payment/le-bloc-payment.md`, lot P1.c) : le carnet du bloc `card-payment`
 * (`succeededRefundsOf`, trié par `recordedAt, id` — l'ordre que le
 * rapprochement suppose pour ventiler le dernier avoir au reste exact), et
 * leur rapprochement dans `public.refund_credit`, la table de la
 * comptabilité. Lecture seule ; deux lectures, sans jointure : `refund_id`
 * est un identifiant opaque, sans clé étrangère vers `payment.card_refund`. La
 * vente à un particulier, si la commande en a une, dit ce qu'elle a fait de
 * chacun.
 */
@Injectable()
export class PrismaRefundsToCreditReader extends RefundsToCreditReader {
  constructor(
    private readonly cards: CardSettlementReader,
    private readonly prisma: PrismaService,
    private readonly sales: RetailSaleRepository,
  ) {
    super();
  }

  async succeededOf(orderId: string): Promise<readonly CreditableRefund[]> {
    const refunds = await this.cards.succeededRefundsOf(orderCardSubject(orderId));
    if (refunds.length === 0) {
      return [];
    }
    const credits = await this.prisma.refundCredit.findMany({
      where: { refundId: { in: refunds.map((refund) => refund.refundId) } },
      select: { refundId: true, creditNoteId: true },
    });
    const byRefund = new Map(credits.map((credit) => [credit.refundId, credit.creditNoteId]));
    const sale = await this.sales.load(orderId);
    return refunds.map((refund) => {
      const retail = sale === null ? undefined : retailRefundOf(sale, refund.refundId);
      const creditNoteId = byRefund.get(refund.refundId) ?? null;
      return {
        refundId: refund.refundId,
        amountCents: refund.amountCents,
        nature: refund.nature,
        creditNoteId,
        // Un mouvement noté « sans avoir » avant sa facture attend encore le sien.
        reconciled: retail === undefined ? byRefund.has(refund.refundId) : creditNoteId !== null,
        ...(retail === undefined ? {} : { retail }),
      };
    });
  }
}

/** Ce que la vente a fait du remboursement ; `undefined` : absorbé avant elle. */
function retailRefundOf(sale: RetailSale, refundId: string): RetailRefund | undefined {
  if (sale.toState().absorbedRefundIds.includes(refundId)) {
    return undefined;
  }
  const movement = sale.movements.find(
    (candidate) => candidate.kind === "refund" && candidate.refundId === refundId,
  );
  return movement === undefined
    ? { kind: "untracked" }
    : { kind: "movement", part: vatBreakdownOfSale(movement.amounts) };
}

/**
 * Le rapprochement d'un remboursement : la SEULE écriture de la comptabilité
 * sur le remboursement par carte, dans SA table (`public.refund_credit`) —
 * plus jamais dans le carnet. Une ligne par remboursement (`refund_id`, clé
 * primaire) ; une ligne déjà là est une course que le verrou de la commande
 * aurait dû empêcher, donc une panne — la transaction de l'avoir est annulée.
 * Une exception : le mouvement d'une vente à un particulier, noté « ajustement
 * sans avoir » avant qu'elle soit facturée, prend son avoir une fois (la base
 * n'admet que ce changement).
 */
@Injectable()
export class PrismaRefundCreditLinks extends RefundCreditLinks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async link(refundId: string, creditNoteId: string, at: Date): Promise<void> {
    const movements = await this.prisma.retailSaleMovement.count({ where: { refundId } });
    if (movements > 0) {
      const { count } = await this.prisma.refundCredit.updateMany({
        where: { refundId, reason: "adjustment", creditNoteId: null },
        data: { reason: "credit_note", creditNoteId },
      });
      if (count === 1) {
        return;
      }
    }
    await this.write(refundId, { creditNoteId, reason: "credit_note" }, at);
  }

  noteAdjustment(refundId: string, at: Date): Promise<void> {
    return this.write(refundId, { creditNoteId: null, reason: "adjustment" }, at);
  }

  private async write(
    refundId: string,
    credit: {
      readonly creditNoteId: string | null;
      readonly reason: "credit_note" | "adjustment";
    },
    at: Date,
  ): Promise<void> {
    const { count } = await this.prisma.refundCredit.createMany({
      data: [{ refundId, ...credit, createdAt: at }],
      skipDuplicates: true,
    });
    if (count !== 1) {
      throw new RefundAlreadyCreditedError(refundId);
    }
  }
}

export class RefundAlreadyCreditedError extends TechnicalError {
  constructor(readonly refundId: string) {
    super(
      "accounting.refund.already_credited",
      `Le remboursement ${refundId} est déjà rapproché (un avoir, ou un ajustement sans avoir) : ` +
        "l'avoir en cours est annulé avec sa transaction. Le signaler à l'équipe technique.",
    );
  }
}
