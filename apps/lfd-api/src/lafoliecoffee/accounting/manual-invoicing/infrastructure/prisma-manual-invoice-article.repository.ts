import { Injectable } from "@nestjs/common";

import type { ManualInvoiceArticle as ArticleRow } from "../../../../platform/database/client/client.js";
import {
  CorruptedRecordError,
  isUniqueViolation,
} from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  INVOICE_UNIT_CODES,
  type InvoiceUnitCode,
} from "../../../../invoicing/channels/body/index.js";
import {
  ManualInvoiceArticle,
  type ManualInvoiceArticleState,
} from "../domain/entities/manual-invoice-article.js";
import { ManualInvoiceArticleCodeTakenError } from "../domain/errors/manual-invoicing-reference-errors.js";
import {
  ManualInvoiceArticleList,
  ManualInvoiceArticleRepository,
  ManualInvoiceArticlesReader,
} from "../domain/ports/manual-invoice-article.repository.js";
import { VatRatePercent } from "../domain/value-objects/vat-rate-percent.js";

function unitOf(raw: string): InvoiceUnitCode {
  const unit = INVOICE_UNIT_CODES.find((code) => code === raw);
  if (unit === undefined) {
    throw new CorruptedRecordError("manual_invoice_article.unit_code");
  }
  return unit;
}

function stateOf(row: ArticleRow): ManualInvoiceArticleState {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    unitCode: unitOf(row.unitCode),
    defaultUnitPriceMillicents: row.defaultUnitPriceMillicents,
    vatRatePercent: row.vatRatePercent.toNumber(),
    activityId: row.activityId,
    createdAt: row.createdAt,
    createdByStaffId: row.createdByStaffId,
    archivedAt: row.archivedAt,
  };
}

@Injectable()
export class PrismaManualInvoiceArticleRepository extends ManualInvoiceArticleRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<ManualInvoiceArticle | null> {
    const row = await this.prisma.manualInvoiceArticle.findUnique({ where: { id } });
    return row === null ? null : ManualInvoiceArticle.restore(stateOf(row));
  }

  async save(article: ManualInvoiceArticle): Promise<void> {
    const { id, vatRatePercent, ...state } = article.toState();
    const data = { ...state, vatRatePercent: VatRatePercent.of(vatRatePercent).toColumn() };
    try {
      await this.prisma.manualInvoiceArticle.upsert({
        where: { id },
        create: { id, ...data },
        update: data,
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        throw new ManualInvoiceArticleCodeTakenError(state.code);
      }
      throw error;
    }
  }
}

@Injectable()
export class PrismaManualInvoiceArticlesReader extends ManualInvoiceArticlesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async active(): Promise<readonly ManualInvoiceArticleState[]> {
    const rows = await this.prisma.manualInvoiceArticle.findMany({
      where: { archivedAt: null },
      orderBy: { code: "asc" },
    });
    return rows.map(stateOf);
  }
}

@Injectable()
export class PrismaManualInvoiceArticleList extends ManualInvoiceArticleList {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listed(includeArchived: boolean): Promise<readonly ManualInvoiceArticleState[]> {
    const rows = await this.prisma.manualInvoiceArticle.findMany({
      where: includeArchived ? {} : { archivedAt: null },
      orderBy: { code: "asc" },
    });
    return rows.map(stateOf);
  }
}
