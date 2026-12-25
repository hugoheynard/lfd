import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ShelfChanges } from "../../shared/shelf-changes/domain/ports/shelf-changes.js";
import { ALL_SHELVES } from "../../shared/shelf-changes/domain/shelf-change-scope.js";
import type { OrderOpening } from "../domain/order-opening.js";
import { OrderOpeningRepository } from "../domain/ports/order-opening.repository.js";
import { ORDER_OPENING_KEY } from "./order-opening.key.js";

/**
 * Adaptateur Prisma de l'écriture du réglage : un `upsert` sur la clé naturelle.
 *
 * Signale tous les rayons : le choix « une opération seule » change ce que la
 * boutique montre aux particuliers, et Workers Cache garderait l'ancienne vue.
 */
@Injectable()
export class PrismaOrderOpeningRepository extends OrderOpeningRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shelves: ShelfChanges,
  ) {
    super();
  }

  async put(settings: OrderOpening): Promise<void> {
    const row = {
      ordersOpenToB2b: settings.ordersOpenToB2b,
      ordersOpenToB2c: settings.ordersOpenToB2c,
      firstServiceDayB2b: dateColumnOf(settings.firstServiceDayB2b),
      firstServiceDayB2c: dateColumnOf(settings.firstServiceDayB2c),
      b2cOperationKey: settings.b2cOperationKey,
      updatedAt: settings.at,
      updatedByStaffId: settings.author.staffUserId,
      updatedByName: settings.author.name,
      updatedByRole: settings.author.role,
    };
    await this.prisma.orderOpening.upsert({
      where: { key: ORDER_OPENING_KEY },
      create: { key: ORDER_OPENING_KEY, ...row },
      update: row,
    });
    this.shelves.changed(ALL_SHELVES);
  }
}

/**
 * Une journée vers une colonne `DATE` : Prisma attend un `Date`, dont il ne
 * garde que le jour UTC — minuit UTC le rend donc à l'identique. Ce n'est pas
 * un instant comparé à l'horloge.
 */
function dateColumnOf(day: string | null): Date | null {
  return day === null ? null : new Date(`${day}T00:00:00.000Z`);
}
