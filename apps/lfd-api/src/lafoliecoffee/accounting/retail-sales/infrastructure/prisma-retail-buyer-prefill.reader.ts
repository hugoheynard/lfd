import { billingAddressPayloadSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { addressCountryCode } from "../../../../invoicing/channels/documents/index.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  RetailBuyerPrefillReader,
  type RetailBuyerPrefill,
} from "../domain/ports/retail-buyer-prefill.reader.js";

/**
 * Pas de mur tenant : l'appelant est une route staff `b2b_accounting`, jamais un
 * client ; la clé est l'id de la commande. Le pays se lit comme la facture
 * électronique le relira : un libellé qu'elle ne connaît pas reste à saisir.
 */
@Injectable()
export class PrismaRetailBuyerPrefillReader extends RetailBuyerPrefillReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async prefillOf(orderId: string): Promise<RetailBuyerPrefill | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        deliveryAddressSnapshot: true,
        placedBy: { select: { firstName: true, lastName: true, email: true } },
      },
    });
    if (row === null) {
      return null;
    }
    const { firstName, lastName, email } = row.placedBy;
    const address = billingAddressPayloadSchema.safeParse(row.deliveryAddressSnapshot).data;
    return {
      name: `${firstName} ${lastName}`.trim(),
      addressLines:
        address === undefined
          ? []
          : [address.ligne1, address.ligne2, `${address.codePostal} ${address.ville}`]
              .map((line) => line.trim())
              .filter((line) => line !== ""),
      countryCode: address === undefined ? null : addressCountryCode([address.pays]),
      email: email.trim() === "" ? null : email,
    };
  }
}
