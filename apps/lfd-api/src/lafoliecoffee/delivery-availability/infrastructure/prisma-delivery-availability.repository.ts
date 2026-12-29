import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ShelfChanges } from "../../shared/shelf-changes/domain/ports/shelf-changes.js";
import { ALL_SHELVES } from "../../shared/shelf-changes/domain/shelf-change-scope.js";
import type { DeliveryAvailability } from "../domain/delivery-availability.js";
import { DeliveryAvailabilityRepository } from "../domain/ports/delivery-availability.repository.js";
import { DELIVERY_AVAILABILITY_KEY } from "./delivery-availability.key.js";

/** Adaptateur Prisma de l'écriture du réglage : un `upsert` sur la clé naturelle. */
@Injectable()
export class PrismaDeliveryAvailabilityRepository extends DeliveryAvailabilityRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shelves: ShelfChanges,
  ) {
    super();
  }

  async put(settings: DeliveryAvailability): Promise<void> {
    const row = {
      openToB2b: settings.openToB2b,
      openToB2c: settings.openToB2c,
      openToB2cStaff: settings.openToB2cStaff,
      windowMode: settings.windowMode,
      deliveryMarginMinutes: settings.deliveryMarginMinutes,
      pickupMarginMinutes: settings.pickupMarginMinutes,
      updatedAt: settings.at,
      updatedByStaffId: settings.author.staffUserId,
      updatedByName: settings.author.name,
      updatedByRole: settings.author.role,
    };
    await this.prisma.deliveryAvailability.upsert({
      where: { key: DELIVERY_AVAILABILITY_KEY },
      create: { key: DELIVERY_AVAILABILITY_KEY, ...row },
      update: row,
    });
    this.shelves.changed(ALL_SHELVES);
  }
}
