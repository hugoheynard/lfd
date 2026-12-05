import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service.js";
import { readingStamps } from "./prisma-write-signal.js";
import { StampSource } from "./stamp-source.js";

/**
 * {@link StampSource} par le pool existant (`PrismaService`, adaptateur `pg`) :
 * pas de second pool qui prendrait sur le quota de connexions. Une requête
 * par appel, tous les sujets demandés à la fois, par clé primaire.
 *
 * La lecture est marquée ({@link readingStamps}) : sans quoi le signal
 * d'écriture, qui tient tout SQL brut pour une écriture possible, prendrait
 * la lecture des estampilles pour une écriture et la relancerait sans fin.
 */
@Injectable()
export class PrismaStampSource extends StampSource {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(subjects: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (subjects.length === 0) {
      return new Map();
    }
    const rows = await readingStamps(
      () => this.prisma.$queryRaw<readonly { subject: string; value: string }[]>`
        SELECT "subject", "value"::text AS "value"
        FROM "public"."cache_stamps"
        WHERE "scope" = '' AND "subject" = ANY (${[...subjects]}::text[])
      `,
    );
    return new Map(rows.map((row) => [row.subject, row.value]));
  }
}
