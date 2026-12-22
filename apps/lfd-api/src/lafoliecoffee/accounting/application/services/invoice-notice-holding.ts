import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { AutoInvoicingStateReader } from "../../domain/ports/auto-invoicing-state.reader.js";
import { InvoiceNoticeHolder } from "../../domain/ports/invoice-notice-holds.js";
import type { MonthlyInvoiceOutcomeKey } from "../../domain/ports/monthly-invoice-outcomes.js";

/**
 * **Retenir l'e-mail d'une facture de clôture hors du mode automatique**
 * (plan `plan-page-procedure-de-prelevement.md`, § 14.1 et 14.5, B2 et S1).
 *
 * Le critère est l'interrupteur, pas l'acteur (décidé par Hugo le
 * 2026-12-07) : coupé, émettre et envoyer sont deux gestes ; ouvert, la
 * facture part à son émission — un clic de rattrapage compris. L'interrupteur
 * est le réglage de l'émission automatique de l'entité de la facture
 * (`facture-emise.md`, « L'émission automatique est un réglage »).
 *
 * Appelé dans la transaction de l'émission, juste après l'issue rangée : la
 * retenue tombe avec la facture, et le fait `invoice.issued`, livré après la
 * validation, la trouve déjà. Les deux émetteurs d'une facture de clôture
 * l'appellent (`IssueMonthlyInvoicesHandler`, `PeriodQuoteInvoicing`), et
 * la facture carte regroupée de la clôture (`CardGroupedPayerInvoicing`) ;
 * la facture carte par commande, hors clôture, part comme avant.
 */
@Injectable()
export class InvoiceNoticeHolding {
  constructor(
    private readonly autoInvoicing: AutoInvoicingStateReader,
    private readonly holder: InvoiceNoticeHolder,
    private readonly clock: Clock,
  ) {}

  async holdIfManual(
    key: Pick<MonthlyInvoiceOutcomeKey, "legalEntityId" | "periodClosesAt">,
    invoiceId: string,
  ): Promise<void> {
    if (await this.autoInvoicing.enabledFor(key.legalEntityId)) {
      return;
    }
    await this.holder.hold({
      invoiceId,
      legalEntityId: key.legalEntityId,
      periodClosesAt: key.periodClosesAt,
      heldAt: this.clock.now(),
    });
  }
}
