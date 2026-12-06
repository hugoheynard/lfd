import { type AddressCrateDeliveryView, crateDeliverySchema } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { AddressKind } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { DeliveryCrateReader } from "../domain/ports/delivery-crate.reader.js";

/** Adaptateur Prisma : une ligne, sous le mur de la société. */
@Injectable()
export class PrismaDeliveryCrateReader extends DeliveryCrateReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async crateOf(companyId: string, addressId: string): Promise<AddressCrateDeliveryView | null> {
    const row = await this.prisma.address.findFirst({
      where: { id: addressId, companyId, kind: AddressKind.delivery, archivedAt: null },
      select: { cratePickupTime: true, cratePickupDay: true },
    });
    if (row === null) {
      return null;
    }
    // Un CHECK tient les deux ensemble, et leur forme : une autre lève.
    return {
      crate:
        row.cratePickupTime === null || row.cratePickupDay === null
          ? null
          : crateDeliverySchema.parse({
              pickupTime: row.cratePickupTime,
              pickupDay: row.cratePickupDay,
            }),
    };
  }
}
