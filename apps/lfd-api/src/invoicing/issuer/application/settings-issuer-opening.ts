import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { IssuerOpening } from "../../channels/requests/issuer-opening.js";
import { InvoiceIssuerSettings } from "../domain/entities/invoice-issuer-settings.js";
import { InvoiceIssuerSettingsRepository } from "../domain/ports/invoice-issuer-settings.repository.js";

/**
 * Ouvre les réglages par défaut d'une société (`InvoiceIssuerSettings.openFor`)
 * dans l'unité de travail de l'appelant, qu'elle rejoint : une société
 * déclarée sans sa ligne d'émetteur n'existe pas, même un instant.
 */
@Injectable()
export class SettingsIssuerOpening extends IssuerOpening {
  constructor(
    private readonly issuers: InvoiceIssuerSettingsRepository,
    private readonly uow: UnitOfWork,
  ) {
    super();
  }

  async openIssuer(legalEntityId: string): Promise<void> {
    await this.uow.run(() => this.issuers.save(InvoiceIssuerSettings.openFor(legalEntityId)));
  }
}
