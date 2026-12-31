import { Injectable } from "@nestjs/common";

import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  ManualInvoiceSettingsReader,
  ManualInvoiceSettingsRepository,
} from "../domain/ports/manual-invoice-settings.repository.js";
import {
  defaultManualInvoiceSettings,
  MANUAL_NOTICE_SENDINGS,
  MANUAL_PAYMENT_CHOICES,
  manualInvoiceSettingsOf,
  type ManualInvoiceSettings,
} from "../domain/value-objects/manual-invoice-settings.js";

@Injectable()
export class PrismaManualInvoiceSettingsReader extends ManualInvoiceSettingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(legalEntityId: string): Promise<ManualInvoiceSettings> {
    const row = await this.prisma.manualInvoiceSettings.findUnique({ where: { legalEntityId } });
    if (row === null) {
      return defaultManualInvoiceSettings(legalEntityId);
    }
    const choice = MANUAL_PAYMENT_CHOICES.find((known) => known === row.defaultPaymentChoice);
    if (choice === undefined) {
      throw new CorruptedRecordError("manual_invoice_settings.default_payment_choice");
    }
    const noticeSending = MANUAL_NOTICE_SENDINGS.find((known) => known === row.noticeSending);
    if (noticeSending === undefined) {
      throw new CorruptedRecordError("manual_invoice_settings.notice_sending");
    }
    return {
      legalEntityId,
      paymentDueDays: row.paymentDueDays,
      defaultPaymentChoice: choice,
      quoteValidityDays: row.quoteValidityDays,
      sundryCustomersLedgerCode: row.sundryCustomersLedgerCode,
      noticeSending,
      directDebitOpen: row.directDebitOpen,
    };
  }
}

@Injectable()
export class PrismaManualInvoiceSettingsRepository extends ManualInvoiceSettingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(
    settings: ManualInvoiceSettings,
    by: { readonly staffId: string; readonly at: Date },
  ): Promise<void> {
    const { legalEntityId, ...values } = manualInvoiceSettingsOf(settings);
    const data = { ...values, updatedAt: by.at, updatedByStaffId: by.staffId };
    await this.prisma.manualInvoiceSettings.upsert({
      where: { legalEntityId },
      create: { legalEntityId, ...data },
      update: data,
    });
  }
}
