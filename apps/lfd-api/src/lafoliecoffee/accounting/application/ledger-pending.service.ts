import { Injectable } from "@nestjs/common";

import { EntityLedger, type LedgerPiece } from "../../../invoicing/channels/readings/index.js";
import { LedgerAccountsReader } from "../domain/ports/ledger-code-register.repository.js";
import { LedgerExportsReader } from "../domain/ports/ledger-exports.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../domain/services/issuing-application.js";
import { BTOB_SALES_ACTIVITY_ID } from "../manual-invoicing/domain/entities/accounting-activity.js";
import { AccountingActivitiesReader } from "../manual-invoicing/domain/ports/accounting-activity.repository.js";
import { ManualInvoiceActivitiesReader } from "../manual-invoicing/domain/ports/manual-invoice-activities.js";
import { ManualInvoiceSettingsReader } from "../manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import { OneOffBuyersReader } from "../manual-invoicing/domain/ports/one-off-buyer.repository.js";
import {
  triageLedgerPieces,
  type LedgerExportFacts,
  type LedgerTriage,
} from "./ledger-export-documents.js";

/** Les pièces jamais exportées d'une société. */
export interface EntityBacklog {
  readonly pieces: readonly LedgerPiece[];
  /** Un premier fichier existe : la suite prend tout ce qui reste. */
  readonly started: boolean;
}

/**
 * **Ce qui n'est encore dans aucun fichier** : toutes les pièces de La Folie
 * Coffee, moins celles déjà parties. La comparaison se fait par identifiant,
 * jamais par date : une pièce tardive ne se perd pas.
 */
@Injectable()
export class LedgerPending {
  constructor(
    private readonly ledger: EntityLedger,
    private readonly exports: LedgerExportsReader,
    private readonly accounts: LedgerAccountsReader,
    private readonly pieceActivities: ManualInvoiceActivitiesReader,
    private readonly activities: AccountingActivitiesReader,
    private readonly oneOffs: OneOffBuyersReader,
    private readonly settings: ManualInvoiceSettingsReader,
  ) {}

  /** Le reste à exporter de chaque société qui a émis au moins une pièce. */
  async byEntity(): Promise<ReadonlyMap<string, EntityBacklog>> {
    const [issued, exported] = await Promise.all([
      this.ledger.idsByEntity(LAFOLIECOFFEE_ISSUING_APPLICATION),
      this.exports.exportedInvoiceIds(),
    ]);
    const pending = [...issued.values()].flat().filter((id) => !exported.has(id));
    const pieces = new Map((await this.ledger.pieces(pending)).map((piece) => [piece.id, piece]));
    return new Map(
      [...issued].map(([entityId, ids]) => [
        entityId,
        {
          pieces: ids.flatMap((id) => pieces.get(id) ?? []),
          started: ids.some((id) => exported.has(id)),
        },
      ]),
    );
  }

  /** Ce qui peut partir, et ce qui est retenu. */
  async triage(
    pieces: readonly LedgerPiece[],
    entity: { readonly id: string; readonly name: string },
  ): Promise<LedgerTriage> {
    if (pieces.length === 0) {
      return { ready: [], blocked: [] };
    }
    return triageLedgerPieces(pieces, await this.factsOf(pieces, entity));
  }

  /** Codes, ponctuels « clients divers », activités : quelques lectures par lot. */
  private async factsOf(
    pieces: readonly LedgerPiece[],
    entity: { readonly id: string; readonly name: string },
  ): Promise<LedgerExportFacts> {
    const [accounts, pieceActivities] = await Promise.all([
      this.accounts.all(),
      this.pieceActivities.activitiesOf(pieces.map((piece) => piece.id)),
    ]);
    const codes = new Map(accounts.map((account) => [account.payerCompanyId, account.code]));
    const uncoded = [
      ...new Set(pieces.map((piece) => piece.payerCompanyId).filter((payer) => !codes.has(payer))),
    ];
    const [oneOffs, activities] = await Promise.all([
      this.oneOffs.byIds(uncoded),
      this.activities.byIds([...new Set([BTOB_SALES_ACTIVITY_ID, ...pieceActivities.values()])]),
    ]);
    const sundryPayers = new Set(
      oneOffs.filter((buyer) => buyer.ledgerChoice === "common").map((buyer) => buyer.id),
    );
    return {
      entityName: entity.name,
      codes,
      sundryPayers,
      sundryCode:
        sundryPayers.size === 0
          ? null
          : (await this.settings.of(entity.id)).sundryCustomersLedgerCode,
      pieceActivities,
      activities: new Map(activities.map((activity) => [activity.id, activity])),
    };
  }
}
