import { Injectable } from "@nestjs/common";

import { violatedConstraint } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { StockLocation } from "../domain/entities/stock-location.js";
import {
  BinCodeTakenError,
  OnlineAlreadyHostedError,
  TransitAlreadyOpenError,
} from "../domain/errors/location-errors.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { toDomain } from "./stock-location.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de l'emplacement : la ligne et ses
 * adresses, telles que l'agrégat les rend. Une adresse ne se supprime jamais :
 * elle s'archive, et l'adaptateur ne fait qu'écrire ou mettre à jour.
 *
 * Les trois unicités de la base (un transit, un en-ligne actif par entrepôt,
 * un code par emplacement) se traduisent en l'erreur que le geste lève quand
 * il les voit avant : deux saisies simultanées finissent sur le même message,
 * pas sur un 500.
 */
@Injectable()
export class PrismaStockLocationRepository extends StockLocationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<StockLocation | null> {
    const row = await this.prisma.folieShopStockLocation.findUnique({
      where: { id },
      include: { bins: true },
    });
    return row === null ? null : toDomain(row);
  }

  /** `NO KEY` : le geste n'attend pas les écritures qui ne font que citer l'emplacement. */
  async hold(id: string): Promise<StockLocation | null> {
    await this.prisma.$queryRaw`
      SELECT "id" FROM "folie_shop"."stock_location" WHERE "id" = ${id} FOR NO KEY UPDATE`;
    return this.load(id);
  }

  /** `FOR SHARE` s'exclut avec le `NO KEY UPDATE` de {@link hold}, et pas avec lui-même. */
  async keep(ids: readonly string[]): Promise<ReadonlyMap<string, StockLocation>> {
    const asked = [...ids];
    // L'hôte d'un emplacement ne change jamais : il se lit avant tout verrou.
    const hosts = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "host"."id" FROM "folie_shop"."stock_location" AS "host"
      WHERE "host"."id" IN (
        SELECT "hosted_in_id" FROM "folie_shop"."stock_location" WHERE "id" = ANY(${asked}))
      ORDER BY "host"."id" FOR SHARE OF "host"`;
    await this.prisma.$queryRaw`
      SELECT "id" FROM "folie_shop"."stock_location"
      WHERE "id" = ANY(${asked}) ORDER BY "id" FOR SHARE`;
    const rows = await this.prisma.folieShopStockLocation.findMany({
      where: { id: { in: [...asked, ...hosts.map(({ id }) => id)] } },
      include: { bins: true },
    });
    return new Map(rows.map((row) => [row.id, toDomain(row)]));
  }

  async save(location: StockLocation): Promise<void> {
    try {
      await this.write(location);
    } catch (error: unknown) {
      throw translated(error, location);
    }
  }

  private async write(location: StockLocation): Promise<void> {
    const { bins, ...columns } = location.toPersistence();
    await this.prisma.folieShopStockLocation.upsert({
      where: { id: columns.id },
      create: columns,
      update: { name: columns.name, status: columns.status },
    });
    for (const bin of bins) {
      await this.prisma.folieShopStockBin.upsert({
        where: { id: bin.id },
        create: { ...bin, locationId: location.id },
        update: { status: bin.status },
      });
    }
  }
}

function translated(error: unknown, location: StockLocation): unknown {
  const constraint = violatedConstraint(error);
  if (constraint === null) {
    return error;
  }
  if (constraint.includes("single_transit")) {
    return new TransitAlreadyOpenError();
  }
  if (constraint.includes("single_online")) {
    return new OnlineAlreadyHostedError(location.hostedInId ?? location.name);
  }
  if (constraint.includes("code")) {
    return new BinCodeTakenError(location.name, null);
  }
  return error;
}
