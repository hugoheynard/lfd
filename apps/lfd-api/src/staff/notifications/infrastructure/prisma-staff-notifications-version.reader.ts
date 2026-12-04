import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { StaffNotificationsVersionReader } from "../domain/ports/staff-notifications-version.reader.js";
import { notificationsVersion } from "./notifications-version.js";

/** Une agrégation : le nombre de lignes, la dernière arrivée, la dernière lecture. */
@Injectable()
export class PrismaStaffNotificationsVersionReader extends StaffNotificationsVersionReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async versionOf(): Promise<number> {
    const found = await this.prisma.staffNotification.aggregate({
      _count: true,
      _max: { occurredAt: true, readAt: true },
    });
    return notificationsVersion(found._count, found._max.occurredAt, found._max.readAt);
  }
}
