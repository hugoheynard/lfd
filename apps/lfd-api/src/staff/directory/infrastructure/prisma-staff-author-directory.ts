import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { heldRoleKey, heldRoleLabel } from "../../permissions/infrastructure/held-role.js";
import {
  StaffAuthorDirectory,
  StaffAuthorReferences,
  StaffAuthors,
  type StaffAuthor,
} from "../domain/staff-author-directory.js";
import { type AuthorRow, StaffAuthorIndex } from "./staff-author-index.js";

/**
 * Adaptateur de {@link StaffAuthorDirectory} : résout dans l'index gardé en
 * mémoire ({@link StaffAuthorIndex}), qui ne relit la base qu'à son échéance
 * ou pour une référence jamais vue.
 */
@Injectable()
export class PrismaStaffAuthorDirectory extends StaffAuthorDirectory {
  constructor(private readonly index: StaffAuthorIndex) {
    super();
  }

  async identify(references: readonly (string | null)[]): Promise<StaffAuthors> {
    const rows = await this.index.rowsFor(distinct(references));
    return new StaffAuthors(
      new Map(
        [...rows].map(([reference, row]): [string, StaffAuthor] => [reference, toAuthor(row)]),
      ),
    );
  }
}

/**
 * Adaptateur de {@link StaffAuthorReferences} : retrouve la fiche par la même
 * résolution que l'annuaire, puis rassemble tout ce sous quoi elle a écrit.
 */
@Injectable()
export class PrismaStaffAuthorReferences extends StaffAuthorReferences {
  constructor(
    private readonly prisma: PrismaService,
    private readonly directory: StaffAuthorDirectory,
  ) {
    super();
  }

  async referencesOf(reference: string): Promise<readonly string[]> {
    const author = (await this.directory.identify([reference])).find(reference);
    if (author === null) {
      return [reference];
    }
    const [fiche, aliases] = await Promise.all([
      this.prisma.staffUser.findUnique({
        where: { id: author.staffUserId },
        select: { auth0Id: true },
      }),
      this.prisma.staffSubjectAlias.findMany({
        where: { staffUserId: author.staffUserId },
        select: { sub: true },
      }),
    ]);
    return distinct([
      reference,
      author.staffUserId,
      fiche?.auth0Id ?? null,
      ...aliases.map((alias) => alias.sub),
    ]);
  }
}

function toAuthor(row: AuthorRow): StaffAuthor {
  return {
    staffUserId: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    role: heldRoleKey(row),
    roleLabel: heldRoleLabel(row),
    jobTitle: row.jobTitle,
  };
}

/** Les références utiles, sans doublon ni vide — l'ordre d'arrivée est gardé. */
function distinct(references: readonly (string | null)[]): string[] {
  return [
    ...new Set(
      references.filter(
        (reference): reference is string => reference !== null && reference.trim() !== "",
      ),
    ),
  ];
}
