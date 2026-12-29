import { Injectable } from "@nestjs/common";

import { EntityLedger, type LedgerPiece } from "../../../invoicing/channels/readings/index.js";
import { InvoiceCardAccountsReader } from "../domain/ports/invoice-card-accounts.reader.js";
import { LedgerAccountsReader } from "../domain/ports/ledger-code-register.repository.js";
import { LedgerExportsReader } from "../domain/ports/ledger-exports.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../domain/services/issuing-application.js";
import {
  BTOB_SALES_ACTIVITY_ID,
  BTOC_SALES_ACTIVITY_ID,
  OUTSIDE_LEDGER_ACTIVITY_ID,
} from "../manual-invoicing/domain/entities/accounting-activity.js";
import { AccountingActivitiesReader } from "../manual-invoicing/domain/ports/accounting-activity.repository.js";
import { ManualInvoiceActivitiesReader } from "../manual-invoicing/domain/ports/manual-invoice-activities.js";
import { ManualInvoiceSettingsReader } from "../manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import { OneOffBuyersReader } from "../manual-invoicing/domain/ports/one-off-buyer.repository.js";
import {
  RetailLedgerReader,
  type RetailLedgerEntry,
} from "../retail-sales/domain/ports/retail-ledger.reader.js";
import {
  triageLedgerPieces,
  type LedgerExportFacts,
  type LedgerTriage,
} from "./ledger-export-documents.js";
import { triageRetailEntries, type RetailLedgerTriage } from "./retail-ledger-documents.js";

/** Ce qui n'est encore dans aucun fichier d'une société. */
export interface EntityBacklog {
  readonly pieces: readonly LedgerPiece[];
  /**
   * Ses ventes aux particuliers et leurs mouvements. Vide avant le premier
   * fichier, qui dit ce que le cabinet a déjà et n'en contient aucune.
   */
  readonly retail: readonly RetailLedgerEntry[];
  /**
   * Ses factures à des particuliers, et leurs avoirs : écartés pour toujours,
   * leur vente est dans l'export.
   */
  readonly setAsideCount: number;
  /** Les factures libres tenues hors circuits par choix, et leurs avoirs. */
  readonly outside: readonly LedgerPiece[];
  /** Un premier fichier existe : la suite prend tout ce qui reste. */
  readonly started: boolean;
}

/**
 * **Ce qui n'est encore dans aucun fichier** : toutes les pièces de La Folie
 * Coffee, moins celles déjà parties, et les ventes aux particuliers. La
 * comparaison se fait par identifiant, jamais par date : une pièce tardive ne
 * se perd pas.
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
    private readonly retail: RetailLedgerReader,
    private readonly cardAccounts: InvoiceCardAccountsReader,
  ) {}

  /** Le reste à exporter de chaque société qui a émis une pièce, ou vendu à un particulier. */
  async byEntity(): Promise<ReadonlyMap<string, EntityBacklog>> {
    const [issued, exported, started, retail] = await Promise.all([
      this.ledger.idsByEntity(LAFOLIECOFFEE_ISSUING_APPLICATION),
      this.exports.exportedInvoiceIds(),
      this.exports.startedEntityIds(),
      this.retail.pending(),
    ]);
    const pending = [...issued.values()].flat().filter((id) => !exported.has(id));
    const pieces = await this.ledger.pieces(pending);
    const [retailBuyers, activities] = await Promise.all([
      this.retailBuyersOf(pieces),
      this.pieceActivities.activitiesOf(pieces.map((piece) => piece.id)),
    ]);
    const outside = (piece: LedgerPiece): boolean =>
      activities.get(piece.id) === OUTSIDE_LEDGER_ACTIVITY_ID;
    const byId = new Map(pieces.map((piece) => [piece.id, piece]));
    const entityIds = new Set([...issued.keys(), ...retail.map((entry) => entry.legalEntityId)]);
    return new Map(
      [...entityIds].map((entityId) => {
        const own = (issued.get(entityId) ?? []).flatMap((id) => byId.get(id) ?? []);
        const sold = own.filter((piece) => !retailBuyers.has(piece.payerCompanyId));
        return [
          entityId,
          {
            pieces: sold.filter((piece) => !outside(piece)),
            retail: started.has(entityId)
              ? retail.filter((entry) => entry.legalEntityId === entityId)
              : [],
            setAsideCount: own.length - sold.length,
            outside: sold.filter(outside),
            started: started.has(entityId),
          },
        ];
      }),
    );
  }

  /** Les pièces qui peuvent partir, et celles qui sont retenues. */
  async triage(
    pieces: readonly LedgerPiece[],
    entity: { readonly id: string; readonly name: string },
  ): Promise<LedgerTriage> {
    if (pieces.length === 0) {
      return { ready: [], blocked: [] };
    }
    return triageLedgerPieces(pieces, await this.factsOf(pieces, entity));
  }

  /** Les ventes et mouvements qui peuvent partir, et ceux qui sont retenus. */
  async triageRetail(entries: readonly RetailLedgerEntry[]): Promise<RetailLedgerTriage> {
    if (entries.length === 0) {
      return { ready: [], blocked: [] };
    }
    const [activity] = await this.activities.byIds([BTOC_SALES_ACTIVITY_ID]);
    return triageRetailEntries(entries, activity);
  }

  /** Parmi les acheteurs de ces pièces, ceux dont la vente est déjà comptée. */
  private async retailBuyersOf(pieces: readonly LedgerPiece[]): Promise<ReadonlySet<string>> {
    const buyers = await this.oneOffs.byIds([
      ...new Set(pieces.map((piece) => piece.payerCompanyId)),
    ]);
    return new Set(
      buyers.filter((buyer) => buyer.ledgerChoice === "retail").map((buyer) => buyer.id),
    );
  }

  /** Codes, ponctuels « clients divers », activités, comptes carte : quelques lectures par lot. */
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
    const [oneOffs, activities, cardAccounts] = await Promise.all([
      this.oneOffs.byIds(uncoded),
      this.activities.byIds([...new Set([BTOB_SALES_ACTIVITY_ID, ...pieceActivities.values()])]),
      this.cardAccounts.accountsOf(paidByCard(pieces)),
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
      cardAccounts,
    };
  }
}

/** Les factures acquittées par carte dont une pièce prend le canal. */
function paidByCard(pieces: readonly LedgerPiece[]): readonly string[] {
  return [
    ...new Set(
      pieces
        .filter(({ settlement }) => settlement.means === "card_paid")
        .map(({ settlement }) => settlement.invoiceId),
    ),
  ];
}
