import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CounterParticularFile } from "../domain/entities/counter-particular-file.js";
import { CounterParticularFileRepository } from "../domain/ports/counter-particular-file.repository.js";
import { EmailAddress } from "../domain/value-objects/email-address.js";

/**
 * Adaptateur de la fiche particulier du comptoir. `users.email` dit l'absence
 * par la chaîne vide : `toDomain` la rend `null`, `save` n'écrit qu'une adresse
 * posée.
 */
@Injectable()
export class PrismaCounterParticularFileRepository extends CounterParticularFileRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(userId: string): Promise<CounterParticularFile | null> {
    const row = await this.prisma.user.findFirst({
      where: { id: userId, status: { not: "disabled" } },
      select: { id: true, email: true, auth0Sub: true, _count: { select: { memberships: true } } },
    });
    if (row === null) {
      return null;
    }
    return CounterParticularFile.rehydrate({
      id: row.id,
      email: row.email.trim() === "" ? null : EmailAddress.create(row.email),
      connectable: row.auth0Sub !== null,
      member: row._count.memberships > 0,
    });
  }

  async save(file: CounterParticularFile): Promise<void> {
    if (file.email === null) {
      return;
    }
    await this.prisma.user.update({
      where: { id: file.id },
      data: { email: file.email.value, emailVerified: false },
    });
  }
}
