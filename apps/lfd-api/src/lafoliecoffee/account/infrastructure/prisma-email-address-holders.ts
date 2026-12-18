import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EmailHolder } from "../domain/entities/counter-particular-file.js";
import { EmailAddressHolders } from "../domain/ports/email-address-holders.js";
import type { EmailAddress } from "../domain/value-objects/email-address.js";

interface HolderRow {
  readonly id: string;
  readonly first_name: string;
}

/**
 * Adaptateur : le verrou de transaction sur l'adresse normalisée, puis la
 * lecture par **égalité** sur la forme normalisée (jamais un `ILIKE`, qui
 * n'échappe pas `_`). Les fiches désactivées comptent : une adresse reste
 * celle de son histoire.
 */
@Injectable()
export class PrismaEmailAddressHolders extends EmailAddressHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderUnderLock(email: EmailAddress): Promise<EmailHolder | null> {
    const key = `users-email:${email.value}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const [row] = await this.prisma.$queryRaw<readonly HolderRow[]>`
      SELECT u.id, u.first_name
      FROM public.users u
      WHERE lower(btrim(u.email)) = ${email.value}
      ORDER BY u.created_at, u.id
      LIMIT 1
    `;
    return row === undefined ? null : { id: row.id, firstName: row.first_name };
  }
}
