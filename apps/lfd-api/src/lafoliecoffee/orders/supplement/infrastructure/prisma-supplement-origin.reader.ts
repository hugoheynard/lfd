import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { promotionBuyerKindOf } from "../../domain/value-objects/order-promotion-buyer-kind.js";
import { offerMarkOf, settlementRegimeOf } from "../../domain/services/settlement-regime.js";
import { BudgetCommitment } from "../../domain/value-objects/budget-commitment.js";
import { ExternalOrderNumber } from "../../domain/value-objects/external-order-number.js";
import { giftOf } from "../../domain/value-objects/gift-line.js";
import { refundPositionOf } from "../../domain/value-objects/refund-position.js";
import {
  REVISABLE_ORDER_SELECT,
  toRevisableOrder,
} from "../../revision/infrastructure/revisable-order.row.js";
import {
  SupplementOriginReader,
  type SupplementOriginRecord,
} from "../domain/ports/supplement-origin.reader.js";

/**
 * Ce que le complément lit de son origine : la lecture d'une révision — son
 * identité figée, ses lignes, ses remises à rejouer —, plus la passation, la
 * remise, le solde, l'engagement budgétaire, la facture à part et la référence
 * du client.
 */
const SUPPLEMENT_ORIGIN_SELECT = {
  ...REVISABLE_ORDER_SELECT,
  createdAt: true,
  handedOverAt: true,
  receivedOn: true,
  billableTotalCents: true,
  settledOn: true,
  budgetCommitmentNumber: true,
  budgetCommitmentServiceCode: true,
  externalOrderNumber: true,
  separateInvoiceOrderId: true,
} as const;

/**
 * La position de remboursement carte n'est pas lue : le complément n'admet
 * qu'une origine au compte, offerte ou interne, et ne lit rien de ce qui a
 * été encaissé.
 */
const UNREAD_REFUNDS = refundPositionOf(0, 0, 0);

/** `@db.Date` composé à minuit UTC : le jour se relit tel quel. */
function dayOf(date: Date | null): string | null {
  return date === null ? null : date.toISOString().slice(0, 10);
}

/**
 * L'adaptateur de {@link SupplementOriginReader} : une lecture de `orders`
 * et de ses lignes et remises. Sous le verrou de l'appelant, elle passe par
 * sa transaction (`PrismaService`, transactionnel).
 */
@Injectable()
export class PrismaSupplementOriginReader extends SupplementOriginReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async originOf(orderId: string): Promise<SupplementOriginRecord | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: SUPPLEMENT_ORIGIN_SELECT,
    });
    if (row === null) {
      return null;
    }
    const order = toRevisableOrder(row, UNREAD_REFUNDS);
    const gift = giftOf(order);
    return {
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      status: order.status,
      supply: order.supply,
      regime: settlementRegimeOf(
        row.paymentStatus,
        row.totalCents,
        order.settlementVenue,
        offerMarkOf(row.offerNature),
        row.intendedSettlement,
      ),
      placedAt: row.createdAt,
      handedOverAt: row.handedOverAt,
      receivedOn: dayOf(row.receivedOn),
      billableSettled: row.billableTotalCents !== null,
      settledOn: dayOf(row.settledOn),
      companyId: order.companyId,
      billedCompanyId: order.billedCompanyId,
      principal: order.principal,
      placedByUserId: order.placedByUserId,
      buyerKind: order.buyerKind,
      // Le public figé de l'origine, sinon sa porte : jamais le réglage du jour (B1).
      promotionBuyerKind: promotionBuyerKindOf(order),
      fulfillment: order.fulfillment,
      agreed: order.agreed,
      requestedDeliveryDate: row.requestedDeliveryDate,
      salesTerms: order.salesTerms,
      budgetCommitment: BudgetCommitment.stored(
        row.budgetCommitmentNumber,
        row.budgetCommitmentServiceCode,
      ),
      externalOrderNumber: ExternalOrderNumber.stored(row.externalOrderNumber),
      ...(row.separateInvoiceOrderId === null
        ? {}
        : { separateInvoiceOrderId: row.separateInvoiceOrderId }),
      deliveryVatMode: order.deliveryVatMode,
      deliveryFeeAdjustment: order.deliveryFeeAdjustment,
      freeDeliveryThresholdCents: order.freeDeliveryThresholdCents,
      lines: order.lines,
      discounts: {
        activeDiscounts: order.activeDiscounts,
        discountPromotionId: order.discountPromotionId,
        discountAdjustment: order.discountAdjustment,
        discountLabel: order.discountLabel,
        discountCents: order.discountCents,
        discountTtcCents: order.discountTtcCents,
      },
      ...(order.offer === undefined ? {} : { offer: order.offer }),
      ...(gift === null ? {} : { giftOfferId: gift.offerId }),
    };
  }
}
