import { Injectable } from "@nestjs/common";

import type { StampedCache } from "../../../platform/cache/stamped-cache.js";
import { StampedCaches } from "../../../platform/cache/stamped-caches.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { StaffNotificationsVersionReader } from "../domain/ports/staff-notifications-version.reader.js";
import { notificationsVersion } from "./notifications-version.js";

/** La seule clé : le numéro est celui de toute la table. */
const BELL = "bell";

async function readVersion(prisma: PrismaService): Promise<number> {
  const found = await prisma.staffNotification.aggregate({
    _count: true,
    _max: { occurredAt: true, readAt: true },
  });
  return notificationsVersion(found._count, found._max.occurredAt, found._max.readAt);
}

/**
 * **Le numéro de la cloche, gardé sous l'estampille `staff-notifications`.**
 *
 * Le numéro est une agrégation de toute la table : le nombre de lignes, la
 * dernière arrivée, la dernière lecture. La porte des versions le demande au
 * plus une fois par fenêtre ; gardé ici, il ne se relit que quand une
 * notification arrive, disparaît ou est lue — les déclencheurs de
 * `20261205160000_la_cloche_sous_estampille` suivent exactement ce qu'il plie.
 */
@Injectable()
export class PrismaStaffNotificationsVersionReader extends StaffNotificationsVersionReader {
  private readonly version: StampedCache<string, number>;

  constructor(prisma: PrismaService, caches: StampedCaches) {
    super();
    this.version = caches.create({
      subject: "staff-notifications",
      audience: "staff",
      capacity: 1,
      load: () => readVersion(prisma),
    });
  }

  versionOf(): Promise<number> {
    return this.version.get(BELL);
  }
}
