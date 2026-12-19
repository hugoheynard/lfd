import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ParticularLoginReader } from "../domain/ports/particular-login.reader.js";

interface LoginRow {
  readonly connectable: boolean;
}

/**
 * Adaptateur de {@link ParticularLoginReader} : `auth0_sub IS NOT NULL` en
 * SQL, un booléen en sort — la valeur ne quitte pas la base.
 */
@Injectable()
export class PrismaParticularLoginReader extends ParticularLoginReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hasLogin(userId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<readonly LoginRow[]>`
      SELECT (u.auth0_sub IS NOT NULL) AS connectable
      FROM public.users u
      WHERE u.id = ${userId}
    `;
    return rows[0]?.connectable ?? false;
  }
}
