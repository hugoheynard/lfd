import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { ParticularRecord } from "../domain/ports/particular-finder.js";
import { ParticularRecordsReader } from "../domain/ports/particular-records.reader.js";
import { particularRecordOf, type ParticularRow } from "./particular-row.js";
import { PARTICULAR_WHERE } from "./particular-sql.js";

/** Les fiches par lot, sous la même définition d'un particulier que la recherche. */
@Injectable()
export class PrismaParticularRecordsReader extends ParticularRecordsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recordsOf(userIds: readonly string[]): Promise<ReadonlyMap<string, ParticularRecord>> {
    if (userIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<readonly ParticularRow[]>`
      SELECT u.id, u.first_name, u.last_name, u.email, u.phone,
             (u.auth0_sub IS NOT NULL) AS connectable
      FROM public.users u
      WHERE ${PARTICULAR_WHERE}
        AND u.id = ANY(${[...userIds]})
    `;
    return new Map(rows.map((row) => [row.id, particularRecordOf(row)]));
  }
}
