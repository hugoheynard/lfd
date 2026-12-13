import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import type { Colour } from "../domain/entities/colour.js";
import { ColourNameTakenError } from "../domain/errors/colour-errors.js";
import { ColourRepository } from "../domain/ports/colour.repository.js";
import { colourColumns, toDomain } from "./colour.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la couleur : la ligne entière, telle
 * que l'agrégat la rend.
 *
 * Le refus d'unicité de la base (`colour_name_key_key`, seule contrainte
 * unique de la table hors clé primaire) se traduit en la même erreur que le
 * refus du geste : deux saisies simultanées du même nom finissent sur le même
 * message, pas sur un 500.
 */
@Injectable()
export class PrismaColourRepository extends ColourRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<Colour | null> {
    const row = await this.prisma.folieShopColour.findUnique({ where: { id } });
    return row === null ? null : toDomain(row);
  }

  async save(colour: Colour): Promise<void> {
    const columns = colourColumns(colour);
    try {
      await this.prisma.folieShopColour.upsert({
        where: { id: colour.id },
        create: { id: colour.id, ...columns },
        update: columns,
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ColourNameTakenError(colour.name.fr, null);
      }
      throw error;
    }
  }
}
