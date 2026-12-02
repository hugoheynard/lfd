import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { InvoiceIssuerSettings } from "../domain/entities/invoice-issuer-settings.js";
import { LegalEntityChangedConcurrentlyError } from "../domain/errors/creditor-account-review-errors.js";
import { InvoiceIssuerSettingsRepository } from "../domain/ports/invoice-issuer-settings.repository.js";
import { invoiceIssuerSettingsColumns, toInvoiceIssuerSettings } from "./entity-settings.mapper.js";

/**
 * Adaptateur Prisma de la facturation d'une entité.
 *
 * Même verrou optimiste que l'entité, sur SA ligne : `updateMany where
 * { legalEntityId, version }`, et une ligne absente est créée. Le refus porte
 * le code de l'entité modifiée en parallèle — c'est le même geste raté, vu
 * de l'écran.
 */
@Injectable()
export class PrismaInvoiceIssuerSettingsRepository extends InvoiceIssuerSettingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(legalEntityId: string): Promise<InvoiceIssuerSettings | null> {
    const row = await this.prisma.invoiceIssuer.findUnique({ where: { legalEntityId } });
    if (row === null) {
      return null;
    }
    // UNE pièce suffit : c'est son existence qui gèle le préfixe.
    const invoice = await this.prisma.invoice.findFirst({
      where: { legalEntityId },
      select: { id: true },
    });
    return toInvoiceIssuerSettings(row, invoice !== null);
  }

  /** @throws {LegalEntityChangedConcurrentlyError} la ligne a changé depuis la lecture. */
  async save(issuer: InvoiceIssuerSettings): Promise<void> {
    const snapshot = issuer.toPersistence();
    const columns = invoiceIssuerSettingsColumns(snapshot);
    const next = snapshot.version + 1;
    const updated = await this.prisma.invoiceIssuer.updateMany({
      where: { legalEntityId: snapshot.legalEntityId, version: snapshot.version },
      data: { ...columns, version: next },
    });
    if (updated.count === 0) {
      const existing = await this.prisma.invoiceIssuer.findUnique({
        where: { legalEntityId: snapshot.legalEntityId },
        select: { legalEntityId: true },
      });
      if (existing !== null) {
        throw new LegalEntityChangedConcurrentlyError(snapshot.legalEntityId);
      }
      await this.prisma.invoiceIssuer.create({
        data: { legalEntityId: snapshot.legalEntityId, ...columns, version: next },
      });
    }
    issuer.persistedAsNextVersion();
  }

  async prefixHolder(prefix: string, exceptLegalEntityId: string): Promise<string | null> {
    const holder = await this.prisma.invoiceIssuer.findFirst({
      where: { invoicePrefix: prefix, legalEntityId: { not: exceptLegalEntityId } },
      select: { legalEntityId: true },
    });
    return holder?.legalEntityId ?? null;
  }
}
