import { Injectable } from "@nestjs/common";

import { instantToLocal } from "@lfd/contracts";

import { InHousePayersReader } from "../../../account/domain/ports/in-house-payers.reader.js";
import type { LegalEntitySubject } from "../../domain/events/legal-entity.events.js";
import {
  CardGroupedClosureInvoicing,
  type CardGroupedIssue,
} from "../../domain/ports/card-grouped-closure-invoicing.js";
import { CardGroupingSettingsReader } from "../../domain/ports/card-grouping-settings.reader.js";
import { cardGroupedPeriodClosingAt } from "../../domain/services/card-grouping-timeline.js";
import type { InvoicingCalendar } from "../../domain/services/invoicing-calendar.js";
import { lastDayOf } from "../../domain/services/invoicing-closures.js";
import { later } from "../monthly-invoice-issuance.js";
import { CardGroupedPayerInvoicing } from "./card-grouped-payer-invoicing.js";

/**
 * **Les factures regroupées d'une clôture** (`plan-facture-carte-regroupee.md`,
 * § 3.4, § 3.7) — appelées par l'émission de la période, donc par le bouton
 * ET par l'automatisme, après les factures au compte et jamais mêlées à
 * elles.
 *
 * Pour chaque payeur qui a un réglage chez l'entité, n'est pas un de nos
 * restaurants, et dont la période se ferme ici sous `per_period` (le réglage
 * en vigueur à son DÉBUT — `cardGroupedPeriodClosingAt`) : sa facture,
 * payeur par payeur, une transaction chacun. Émise la veille de la clôture,
 * jamais antidatée : après elle, le jour réel (comme la facture de période).
 */
@Injectable()
export class CardGroupedInvoicer extends CardGroupedClosureInvoicing {
  constructor(
    private readonly settings: CardGroupingSettingsReader,
    private readonly inHouse: InHousePayersReader,
    private readonly payers: CardGroupedPayerInvoicing,
  ) {
    super();
  }

  async issueAt(
    legalEntity: LegalEntitySubject,
    calendar: InvoicingCalendar,
    closesAt: Date,
    at: Date,
  ): Promise<readonly CardGroupedIssue[]> {
    const settings = await this.settings.settingsOf(legalEntity.id);
    const inHouse = await this.inHouse.inHouseAmong([...settings.keys()]);
    const issuedOn = later(lastDayOf(closesAt), instantToLocal(at).day);
    const issues: CardGroupedIssue[] = [];
    for (const [payerCompanyId, entries] of [...settings.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const period = cardGroupedPeriodClosingAt(entries, calendar, payerCompanyId, closesAt);
      if (period === null || inHouse.has(payerCompanyId)) {
        continue;
      }
      issues.push(await this.payers.issue({ legalEntity, payerCompanyId, period, issuedOn, at }));
    }
    return issues;
  }
}
