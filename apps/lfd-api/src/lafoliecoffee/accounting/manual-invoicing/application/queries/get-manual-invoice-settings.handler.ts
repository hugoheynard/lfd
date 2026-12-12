import type { ManualInvoiceSettingsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { ManualInvoiceSettingsReader } from "../../domain/ports/manual-invoice-settings.repository.js";
import { GetManualInvoiceSettingsQuery } from "./get-manual-invoice-settings.query.js";

/**
 * **Les réglages de la facture libre d'une société** (`plan-facture-libre.md`,
 * § 2.6 ter) : ses défauts, ou ceux de toute société qui n'a rien réglé.
 *
 * @throws {LegalEntityNotFoundError}
 */
@QueryHandler(GetManualInvoiceSettingsQuery)
export class GetManualInvoiceSettingsHandler implements IQueryHandler<
  GetManualInvoiceSettingsQuery,
  ManualInvoiceSettingsView
> {
  constructor(
    private readonly settings: ManualInvoiceSettingsReader,
    private readonly entities: EntityNames,
  ) {}

  async execute({
    legalEntityId,
  }: GetManualInvoiceSettingsQuery): Promise<ManualInvoiceSettingsView> {
    const names = await this.entities.namesOf([legalEntityId]);
    if (!names.has(legalEntityId)) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    return { ...(await this.settings.of(legalEntityId)) };
  }
}
