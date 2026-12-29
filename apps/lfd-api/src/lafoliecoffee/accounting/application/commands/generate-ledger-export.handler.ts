import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";
import { LEDGER_EXPORT_STOPPING_REASONS } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";

import type { LedgerPiece } from "../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  LedgerExport,
  type ExportedPiece,
  type ExportedRetailEntry,
} from "../../domain/entities/ledger-export.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import {
  LedgerExportAlreadyStartedError,
  LedgerExportBoundUnknownError,
  LedgerExportCodesMissingError,
  LedgerExportStartIncompleteError,
  LedgerExportStartMissingError,
} from "../../domain/errors/ledger-export-errors.js";
import { LedgerExportCreatedEvent } from "../../domain/events/ledger-export-created.event.js";
import { LedgerExportRepository } from "../../domain/ports/ledger-exports.js";
import { ledgerCsv } from "../../domain/services/ledger-csv.js";
import type { RetailLedgerEntry } from "../../retail-sales/domain/ports/retail-ledger.reader.js";
import type { BlockedLedgerPiece } from "../ledger-export-documents.js";
import { LedgerPending, type EntityBacklog } from "../ledger-pending.service.js";
import { GenerateLedgerExportCommand } from "./generate-ledger-export.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const GENERATE_GESTURE = "accounting.generate-ledger-export";

/** Le premier fichier relit toutes les pièces d'une société : plus que les 5 s par défaut. */
const TIMEOUT_MS = 30_000;

/** `AAAA` dans `AAAA-MM-JJ`. */
const YEAR_LENGTH = 4;

/** `381` : un avoir (UNTDID 1001). */
const CREDIT_NOTE = "381";

interface Entity {
  readonly id: string;
  readonly name: string;
}

/**
 * **Génère l'export comptable d'une société** : les pièces jamais parties, puis
 * les ventes aux particuliers, en un fichier gardé. Le verrou se prend avant toute lecture, et la base refuse
 * de toute façon une pièce ou une vente déjà partie. Un code comptable qui manque arrête
 * tout ; une pièce retenue pour une autre raison reste seule à exporter.
 *
 * Le premier fichier d'une société s'arrête à une pièce choisie, et doit être
 * complet jusqu'à elle : il dit ce que le cabinet a déjà, et ne contient aucune
 * vente à un particulier.
 *
 * @throws {LegalEntityNotFoundError}
 * @throws {NothingToExportError}
 * @throws {LedgerExportStartMissingError}
 * @throws {LedgerExportAlreadyStartedError}
 * @throws {LedgerExportBoundUnknownError}
 * @throws {LedgerExportStartIncompleteError}
 * @throws {LedgerExportCodesMissingError}
 */
@CommandHandler(GenerateLedgerExportCommand)
export class GenerateLedgerExportHandler implements ICommandHandler<
  GenerateLedgerExportCommand,
  string
> {
  constructor(
    private readonly entities: EntityNames,
    private readonly pending: LedgerPending,
    private readonly exports: LedgerExportRepository,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  execute(command: GenerateLedgerExportCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: GENERATE_GESTURE,
        subject: intentSubject("ledger-export", [command.legalEntityId, command.upTo]),
      },
      CREATED_ID_REPLAY,
      (seal) => this.generate(command, seal),
    );
  }

  private async generate(
    command: GenerateLedgerExportCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const name = (await this.entities.namesOf([command.legalEntityId])).get(command.legalEntityId);
    if (name === undefined) {
      throw new LegalEntityNotFoundError(command.legalEntityId);
    }
    const entity = { id: command.legalEntityId, name };
    return this.uow.run(
      async () => {
        await this.exports.lock();
        const ledgerExport = await this.build(entity, command);
        await this.exports.save(ledgerExport);
        const state = ledgerExport.toState();
        await this.events.publishTraced(new LedgerExportCreatedEvent(state, name));
        await seal(state.id);
        return state.id;
      },
      { timeoutMs: TIMEOUT_MS },
    );
  }

  private async build(entity: Entity, command: GenerateLedgerExportCommand): Promise<LedgerExport> {
    const backlog = (await this.pending.byEntity()).get(entity.id) ?? {
      pieces: [],
      retail: [],
      setAsideCount: 0,
      outside: [],
      started: false,
    };
    const { ready, blocked } = await this.pending.triage(
      piecesUpTo(backlog, entity, command.upTo),
      entity,
    );
    if (command.upTo !== null && blocked.length > 0) {
      throw new LedgerExportStartIncompleteError(blocked.map(({ piece }) => piece.number));
    }
    assertCodesCreated(blocked);
    const retail = (await this.pending.triageRetail(backlog.retail)).ready;
    const createdAt = this.clock.now();
    const year = Number(instantToLocal(createdAt).day.slice(0, YEAR_LENGTH));
    return LedgerExport.generate({
      id: this.ids.next(),
      year,
      rank: await this.exports.nextRank(year),
      legalEntityId: entity.id,
      entityName: entity.name,
      createdAt,
      createdByStaffId: command.staffId,
      pieces: ready.map(({ piece }) => exportedPieceOf(piece)),
      retailEntries: retail.map(({ entry }) => exportedRetailEntryOf(entry)),
      csv: ledgerCsv([...ready, ...retail].flatMap(({ lines }) => lines)),
    });
  }
}

/** Un code se crée avant d'exporter : sans lui, le reste partirait dans un fichier incomplet. */
function assertCodesCreated(blocked: readonly BlockedLedgerPiece[]): void {
  const uncoded = blocked.filter(({ reason }) =>
    LEDGER_EXPORT_STOPPING_REASONS.includes(reason.code),
  );
  if (uncoded.length > 0) {
    throw new LedgerExportCodesMissingError(
      uncoded.map(({ piece }) => piece.number),
      [...new Set(uncoded.map(({ reason }) => reason.message))],
    );
  }
}

/** Tout le reste à exporter, ou, pour un premier fichier, jusqu'à la pièce choisie. */
function piecesUpTo(
  backlog: EntityBacklog,
  entity: Entity,
  upTo: string | null,
): readonly LedgerPiece[] {
  if (backlog.started && upTo !== null) {
    throw new LedgerExportAlreadyStartedError(entity.name);
  }
  if (backlog.started || backlog.pieces.length === 0) {
    return backlog.pieces;
  }
  if (upTo === null) {
    throw new LedgerExportStartMissingError(entity.name);
  }
  const last = backlog.pieces.findIndex((piece) => piece.number === upTo);
  if (last === -1) {
    throw new LedgerExportBoundUnknownError(upTo);
  }
  return backlog.pieces.slice(0, last + 1);
}

function exportedPieceOf(piece: LedgerPiece): ExportedPiece {
  return {
    invoiceId: piece.id,
    number: piece.number,
    signedTtcCents: piece.type === CREDIT_NOTE ? -piece.totalTtcCents : piece.totalTtcCents,
  };
}

function exportedRetailEntryOf({
  id,
  orderNumber,
  kind,
  amounts,
}: RetailLedgerEntry): ExportedRetailEntry {
  return {
    entryId: id,
    number: orderNumber,
    signedTtcCents: kind === "refund" ? -amounts.ttcCents : amounts.ttcCents,
  };
}
