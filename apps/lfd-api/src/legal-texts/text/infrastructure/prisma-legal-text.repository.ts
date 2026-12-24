import { createHash } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { isUniqueViolation } from "../../../platform/database/json-columns.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import type { LegalTextRef } from "../../channels/legal-text-ref.js";
import { canonical } from "../domain/legal-content.js";
import { LegalTextChangedError } from "../domain/legal-text-errors.js";
import { LegalText } from "../domain/legal-text.js";
import { LegalTextRepository } from "../domain/legal-text.repository.js";
import { contentColumn, readContent } from "./legal-text.mapper.js";

/** `load` verrouille la ligne ; à deux sur un texte jamais écrit, l'unicité départage. */
@Injectable()
export class PrismaLegalTextRepository extends LegalTextRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  async load(ref: LegalTextRef): Promise<LegalText> {
    const { application, holder, kind } = ref;
    await this.prisma.$queryRaw`
      SELECT "id" FROM "legal_texts"."legal_text"
       WHERE "application" = ${application} AND "holder" = ${holder} AND "kind" = ${kind}
         FOR UPDATE`;
    const row = await this.prisma.legalText.findUnique({
      where: { application_holder_kind: { application, holder, kind } },
      include: { versions: { orderBy: { number: "desc" }, take: 1 } },
    });
    if (row === null) {
      return LegalText.blank(this.ids.next(), ref);
    }
    const [current] = row.versions;
    return LegalText.rehydrate({
      id: row.id,
      ref,
      draft: row.draft === null ? null : readContent(row.draft),
      version: row.version,
      current:
        current === undefined
          ? null
          : {
              id: current.id,
              number: current.number,
              content: readContent(current.content),
              publishedAt: current.publishedAt,
              publishedByStaffId: current.publishedByStaffId,
            },
    });
  }

  async save(text: LegalText): Promise<void> {
    const { id, ref, draft, version, born } = text.toPersistence();
    const columns = { draft: draft === null ? Prisma.DbNull : contentColumn(draft), version };
    try {
      const changed = await this.prisma.legalText.updateMany({ where: { id }, data: columns });
      if (changed.count === 0) {
        await this.prisma.legalText.create({ data: { id, ...ref, ...columns } });
      }
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new LegalTextChangedError();
      }
      throw error;
    }
    if (born !== null) {
      await this.prisma.legalTextVersion.create({
        data: {
          id: born.id,
          legalTextId: id,
          number: born.number,
          content: contentColumn(born.content),
          sha256: createHash("sha256").update(canonical(born.content)).digest("hex"),
          publishedAt: born.publishedAt,
          publishedByStaffId: born.publishedByStaffId,
        },
      });
    }
  }
}
