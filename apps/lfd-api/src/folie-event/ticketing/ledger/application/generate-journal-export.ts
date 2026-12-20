import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CompanyWalls } from "../../../programme/channels/index.js";
import { journalCsv } from "../domain/journal-csv.js";
import { JournalExport } from "../domain/journal-export.js";
import { signedTtcCents } from "../domain/journal-piece.js";
import { LedgerSettingsMissingError } from "../domain/ledger-errors.js";
import { JournalExportRepository } from "../domain/ports/journal-exports.ports.js";
import { LedgerSettingsReader } from "../domain/ports/ledger-settings.ports.js";
import { JournalBacklog, type LedgerEntity } from "./journal-backlog.js";
import { walledEntity } from "./ledger-support.js";

/** Le nom stable du geste, dans le registre des intentions. */
const GENERATE_GESTURE = "folie_event.generate-ledger-export";

/** Le premier fichier relit toutes les pièces d'une société : plus que les 5 s par défaut. */
const TIMEOUT_MS = 30_000;

/** `AAAA` dans `AAAA-MM-JJ`. */
const YEAR_LENGTH = 4;

export class GenerateJournalExportCommand {
  constructor(
    readonly legalEntityId: string,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **Génère le fichier du journal d'une société** (`plan-e5.md`, § 12.7) : les
 * pièces jamais parties, en un fichier gardé. Le verrou de la société se prend
 * avant toute lecture ; la base refuse de toute façon une pièce déjà partie.
 * Les pièces retenues restent à exporter. La première pièce d'une commande
 * lui fixe son compte, dans la même transaction.
 *
 * @throws {LedgerEntityNotFoundError}
 * @throws {LedgerSettingsMissingError}
 * @throws {NothingToJournalError}
 * @throws {LedgerPieceAlreadyExportedError}
 */
@CommandHandler(GenerateJournalExportCommand)
export class GenerateJournalExportHandler implements ICommandHandler<
  GenerateJournalExportCommand,
  string
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly names: EntityNames,
    private readonly backlog: JournalBacklog,
    private readonly settings: LedgerSettingsReader,
    private readonly exports: JournalExportRepository,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  async execute(command: GenerateJournalExportCommand): Promise<string> {
    const entity = await walledEntity(
      await this.walls.of(command.staffUserId),
      this.names,
      command.legalEntityId,
    );
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: GENERATE_GESTURE,
        subject: intentSubject("folie-event-ledger-export", [entity.id]),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(
          async () => {
            await this.exports.lock(entity.id);
            const journalExport = await this.build(entity, command.staffUserId);
            await this.exports.save(journalExport);
            const { id } = journalExport.toState();
            await seal(id);
            return id;
          },
          { timeoutMs: TIMEOUT_MS },
        ),
    );
  }

  private async build(entity: LedgerEntity, staffUserId: string): Promise<JournalExport> {
    const settings = await this.settings.of(entity.id);
    if (settings === null) {
      throw new LedgerSettingsMissingError(entity.name);
    }
    const { ready, newPurchaseAccounts } = await this.backlog.triage(entity);
    const createdAt = this.clock.now();
    const year = Number(instantToLocal(createdAt).day.slice(0, YEAR_LENGTH));
    return JournalExport.generate({
      id: this.ids.next(),
      year,
      rank: await this.exports.nextRank(entity.id, year),
      legalEntityId: entity.id,
      entityName: entity.name,
      journalCode: settings.journalCode,
      createdAt,
      createdByStaffId: staffUserId,
      pieces: ready.map(({ piece }) => ({
        invoiceId: piece.invoiceId,
        number: piece.number,
        signedTtcCents: signedTtcCents(piece),
      })),
      purchaseAccounts: newPurchaseAccounts,
      csv: journalCsv(ready.flatMap(({ lines }) => lines)),
    });
  }
}
