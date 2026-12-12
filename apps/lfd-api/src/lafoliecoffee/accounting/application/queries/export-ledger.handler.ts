import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  EntityMonthLedger,
  type LedgerPiece,
} from "../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import { SundryCustomersLedgerCodeMissingError } from "../../domain/errors/ledger-export-errors.js";
import { LedgerAccountsReader } from "../../domain/ports/ledger-code-register.repository.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../../domain/services/issuing-application.js";
import { ledgerCsv } from "../../domain/services/ledger-csv.js";
import { ledgerEntries } from "../../domain/services/ledger-entries.js";
import { BTOB_SALES_ACTIVITY_ID } from "../../manual-invoicing/domain/entities/accounting-activity.js";
import { AccountingActivitiesReader } from "../../manual-invoicing/domain/ports/accounting-activity.repository.js";
import { ManualInvoiceActivitiesReader } from "../../manual-invoicing/domain/ports/manual-invoice-activities.js";
import { ManualInvoiceSettingsReader } from "../../manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import { OneOffBuyersReader } from "../../manual-invoicing/domain/ports/one-off-buyer.repository.js";
import { ledgerDocuments, type LedgerExportFacts } from "../ledger-export-documents.js";
import { ExportLedgerQuery } from "./ledger-export-queries.js";

/** Le fichier et le nom qu'on propose au navigateur. */
export interface LedgerFile {
  readonly csv: string;
  readonly fileName: string;
}

/**
 * Le journal VE3 d'une société pour un mois : la lecture nommée du bloc
 * `invoicing`, puis le service pur qui écrit chaque pièce. Seules les pièces
 * vendues par La Folie Coffee y entrent. Chaque pièce va aux comptes de
 * produit de son activité (`manual_invoice`, lue par lot ; absente : « BTOB -
 * ventes PF »), en vigueur à son jour d'émission ; un acheteur ponctuel va à
 * son code, ou au compte « clients divers » de la société
 * (`plan-facture-libre.md`, § 2.8, § 2.10). Un mois sans pièce rend l'en-tête
 * seul ; une société inconnue est un 404, jamais un fichier vide qu'on
 * prendrait pour un mois calme.
 *
 * @throws {LegalEntityNotFoundError} l'identifiant ne désigne aucune société.
 * @throws {MissingLedgerCodesError} un client du mois n'a pas de code figé.
 * @throws {SundryCustomersLedgerCodeMissingError} un ponctuel « clients divers »
 *         alors que la société n'en a pas réglé le code.
 * @throws {UnknownVatRateInLedgerError} un taux sans compte dans l'activité de sa pièce.
 */
@QueryHandler(ExportLedgerQuery)
export class ExportLedgerHandler implements IQueryHandler<ExportLedgerQuery, LedgerFile> {
  constructor(
    private readonly entities: EntityNames,
    private readonly ledger: EntityMonthLedger,
    private readonly accounts: LedgerAccountsReader,
    private readonly pieceActivities: ManualInvoiceActivitiesReader,
    private readonly activities: AccountingActivitiesReader,
    private readonly oneOffs: OneOffBuyersReader,
    private readonly settings: ManualInvoiceSettingsReader,
  ) {}

  async execute(query: ExportLedgerQuery): Promise<LedgerFile> {
    const entityName = (await this.entities.namesOf([query.legalEntityId])).get(
      query.legalEntityId,
    );
    if (entityName === undefined) {
      throw new LegalEntityNotFoundError(query.legalEntityId);
    }
    const pieces = await this.ledger.of(
      query.legalEntityId,
      LAFOLIECOFFEE_ISSUING_APPLICATION,
      query.year,
      query.month,
    );
    const facts = await this.factsOf(pieces, query.legalEntityId, entityName);
    const monthTag = `${String(query.year)}-${String(query.month).padStart(2, "0")}`;
    return {
      csv: ledgerCsv(ledgerEntries(ledgerDocuments(pieces, facts))),
      fileName: `VE3-${monthTag}.csv`,
    };
  }

  /** Codes, ponctuels « clients divers », activités : quelques lectures par lot. */
  private async factsOf(
    pieces: readonly LedgerPiece[],
    legalEntityId: string,
    entityName: string,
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
    const sundryCode =
      sundryPayers.size === 0
        ? null
        : (await this.settings.of(legalEntityId)).sundryCustomersLedgerCode;
    if (sundryPayers.size > 0 && sundryCode === null) {
      throw new SundryCustomersLedgerCodeMissingError(entityName);
    }
    return {
      codes,
      sundryPayers,
      sundryCode,
      pieceActivities,
      activities: new Map(activities.map((activity) => [activity.id, activity])),
    };
  }
}
