import { companyDisplayName } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  CartOwnersReader,
  type CartCompany,
  type CartOwners,
} from "../domain/ports/cart-owners.reader.js";

/** `CartOwnersReader` sur `companies` et `users` : deux lectures par lot. */
@Injectable()
export class PrismaCartOwnersReader extends CartOwnersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ownersOf(companyIds: readonly string[], userIds: readonly string[]): Promise<CartOwners> {
    const [companies, users] = await Promise.all([
      this.prisma.company.findMany({
        // Un compte supprimé sort des vues du staff : ses paniers aussi.
        where: { id: { in: [...new Set(companyIds)] }, archivedAt: null },
        select: { id: true, reference: true, raisonSociale: true, enseigne: true },
      }),
      this.prisma.user.findMany({
        where: { id: { in: [...new Set(userIds)] } },
        select: { id: true, firstName: true, lastName: true },
      }),
    ]);
    const persons = new Map<string, string>();
    for (const user of users) {
      const name = `${user.firstName.trim()} ${user.lastName.trim()}`.trim();
      if (name !== "") {
        persons.set(user.id, name);
      }
    }
    return {
      companies: new Map<string, CartCompany>(
        companies.map((company) => [
          company.id,
          { name: companyDisplayName(company), reference: company.reference },
        ]),
      ),
      persons,
    };
  }
}
