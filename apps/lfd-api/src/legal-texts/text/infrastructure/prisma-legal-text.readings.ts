import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { LegalTextRef } from "../../channels/legal-text-ref.js";
import { LegalDrafts, type LegalDraft } from "../../channels/readings/legal-drafts.js";
import {
  PublishedLegalTexts,
  type LegalVersion,
  type LegalVersionMark,
} from "../../channels/readings/published-legal-texts.js";
import { LegalText } from "../domain/legal-text.js";
import { readContent, readKind } from "./legal-text.mapper.js";

@Injectable()
export class PrismaPublishedLegalTexts extends PublishedLegalTexts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async inForce({ application, holder, kind }: LegalTextRef): Promise<LegalVersionMark | null> {
    const row = await this.prisma.legalTextVersion.findFirst({
      where: { legalText: { application, holder, kind } },
      orderBy: { number: "desc" },
      select: { id: true, number: true, publishedAt: true },
    });
    return row === null
      ? null
      : { versionId: row.id, number: row.number, publishedAt: row.publishedAt };
  }

  async version(versionId: string): Promise<LegalVersion | null> {
    const row = await this.prisma.legalTextVersion.findUnique({
      where: { id: versionId },
      include: {
        legalText: {
          include: {
            versions: { orderBy: { number: "desc" }, take: 1, select: { id: true } },
          },
        },
      },
    });
    if (row === null) {
      return null;
    }
    const { application, holder, kind, versions } = row.legalText;
    return {
      versionId: row.id,
      number: row.number,
      publishedAt: row.publishedAt,
      ref: { application, holder, kind: readKind(kind) },
      content: readContent(row.content),
      superseded: versions[0]?.id !== row.id,
    };
  }
}

@Injectable()
export class PrismaLegalDrafts extends LegalDrafts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(application: string, holders: readonly string[]): Promise<readonly LegalDraft[]> {
    const rows = await this.prisma.legalText.findMany({
      where: { application, holder: { in: [...holders] } },
      include: { versions: { orderBy: { number: "desc" }, take: 1 } },
      orderBy: [{ holder: "asc" }, { kind: "asc" }],
    });
    return rows.map(({ id, holder, kind, draft, version, versions: [last] }) => {
      const current =
        last === undefined
          ? null
          : {
              id: last.id,
              number: last.number,
              content: readContent(last.content),
              publishedAt: last.publishedAt,
              publishedByStaffId: last.publishedByStaffId,
            };
      const text = LegalText.rehydrate({
        id,
        ref: { application, holder, kind: readKind(kind) },
        draft: draft === null ? null : readContent(draft),
        version,
        current,
      });
      const held = text.toPersistence();
      return {
        ref: held.ref,
        draft: held.draft,
        version,
        published:
          current === null
            ? null
            : {
                versionId: current.id,
                number: current.number,
                publishedAt: current.publishedAt,
                publishedByStaffId: current.publishedByStaffId,
              },
        unpublishedChanges: text.hasUnpublishedChanges,
      };
    });
  }
}
