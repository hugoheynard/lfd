import type { AddressCrateDeliveryView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { AddressKind } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { DeliveryCrateReader } from "../domain/ports/delivery-crate.reader.js";
import { CRATE_COLUMNS, crateDeliveryOfRow } from "./crate-delivery.columns.js";

/** Adaptateur Prisma : une ligne, sous le mur de la société. */
@Injectable()
export class PrismaDeliveryCrateReader extends DeliveryCrateReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async crateOf(companyId: string, addressId: string): Promise<AddressCrateDeliveryView | null> {
    const row = await this.prisma.address.findFirst({
      where: { id: addressId, companyId, kind: AddressKind.delivery, archivedAt: null },
      select: CRATE_COLUMNS,
    });
    if (row === null) {
      return null;
    }
    return { crate: crateDeliveryOfRow(row) };
  }
}
