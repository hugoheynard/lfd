import {
  EVERY_STAFF,
  type GlobalVersionSubject,
  type VersionReaders,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { GlobalVersionSource } from "../../../platform/day-versions/global-version-source.js";
import { StaffNotificationsVersionReader } from "../domain/ports/staff-notifications-version.reader.js";

/** La fenêtre de la cloche : celle des journées. */
export const STAFF_NOTIFICATIONS_FRESH_MS = 15_000;

/**
 * Le numéro de la cloche. Chaque onglet relisait ses deux fils toutes les
 * minutes ; il suit désormais ce numéro, que la porte des versions relit au
 * plus une fois par fenêtre, quel que soit le nombre d'onglets ouverts.
 */
@Injectable()
export class StaffNotificationsVersionSource extends GlobalVersionSource {
  readonly subject: GlobalVersionSubject = "staff-notifications";
  readonly readers: VersionReaders = EVERY_STAFF;
  readonly freshMs = STAFF_NOTIFICATIONS_FRESH_MS;

  constructor(private readonly versions: StaffNotificationsVersionReader) {
    super();
  }

  versionOf(): Promise<number> {
    return this.versions.versionOf();
  }
}
