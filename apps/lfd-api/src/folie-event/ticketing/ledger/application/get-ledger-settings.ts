import type { FolieEventLedgerSettingsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { CompanyWalls } from "../../../programme/channels/index.js";
import { LedgerSettingsReader } from "../domain/ports/ledger-settings.ports.js";
import { settingsView, walledEntity } from "./ledger-support.js";

export class GetLedgerSettingsQuery {
  constructor(
    readonly legalEntityId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les réglages du journal d'une société**, ou leur absence.
 *
 * @throws {LedgerEntityNotFoundError} la société est inconnue ou hors du mur.
 */
@QueryHandler(GetLedgerSettingsQuery)
export class GetLedgerSettingsHandler implements IQueryHandler<
  GetLedgerSettingsQuery,
  FolieEventLedgerSettingsView
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly names: EntityNames,
    private readonly settings: LedgerSettingsReader,
  ) {}

  async execute(query: GetLedgerSettingsQuery): Promise<FolieEventLedgerSettingsView> {
    const entity = await walledEntity(
      await this.walls.of(query.staffUserId),
      this.names,
      query.legalEntityId,
    );
    return settingsView(entity.id, await this.settings.of(entity.id));
  }
}
