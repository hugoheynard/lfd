import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { OrderOfferedValueRevaluation } from "../domain/ports/order-offered-value-revaluation.js";
import type { OrderOfferedValue } from "../domain/value-objects/order-offer.js";

/** La commande visée n'est pas offerte : sa valeur offerte n'existe pas. */
export class OfferedValueNotWrittenError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "orders.offer.value_not_written",
      `La valeur offerte de la commande ${orderId} n'a pas pu être réécrite : la commande n'est pas offerte. ` +
        "Rien n'a été corrigé ; signalez-le à l'équipe technique avec ce numéro.",
    );
  }
}

/**
 * L'adaptateur de {@link OrderOfferedValueRevaluation}, par le client routé :
 * il écrit dans l'unité de travail du livré corrigé.
 *
 * Une écriture ciblée, et c'est voulu : la valeur offerte n'a pas d'autre
 * règle que « elle existe sur une offerte », que le `WHERE` tient (le CHECK
 * `orders_offer_together` tient le reste), et l'agrégat de passation ne se
 * recharge pas. Le motif (nature, texte, prévenir) n'est jamais touché.
 */
@Injectable()
export class PrismaOrderOfferedValueRevaluation extends OrderOfferedValueRevaluation {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async revalue(orderId: string, value: OrderOfferedValue): Promise<void> {
    const { count } = await this.prisma.order.updateMany({
      where: { id: orderId, offerNature: { not: null } },
      data: {
        offeredTotalCents: value.totalCents,
        offeredVatCents: value.vatCents,
        // Recopiées en objets nus : Prisma refuse une interface dans un champ JSON.
        offeredVatShares: value.vatShares.map((share) => ({
          rate: share.rate,
          amountCents: share.amountCents,
        })),
      },
    });
    if (count !== 1) {
      throw new OfferedValueNotWrittenError(orderId);
    }
  }
}
