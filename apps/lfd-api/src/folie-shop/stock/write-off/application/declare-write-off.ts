import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { ApprovalThresholdRepository } from "../../approval/domain/ports/approval-threshold.repository.js";
import { requireLocation } from "../../location/application/location-support.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockDocumentNumbering } from "../../numbering/domain/ports/stock-document-numbering.js";
import { stockDocumentReference } from "../../numbering/domain/stock-document-reference.js";
import { WriteOff, type WriteOffLine, type WriteOffReason } from "../domain/entities/write-off.js";
import { WriteOffRepository } from "../domain/ports/write-off.repository.js";
import { WRITE_OFF_FACTS, WRITE_OFF_SUBJECT } from "../domain/write-off-facts.js";
import { FreeStock, weightOf } from "./write-off-support.js";

export interface DeclareWriteOffPayload {
  readonly locationId: string;
  readonly reason: WriteOffReason;
  readonly note: string | null;
  readonly lines: readonly Omit<WriteOffLine, "binCode">[];
}

export class DeclareWriteOffCommand {
  constructor(
    readonly payload: DeclareWriteOffPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * **Déclare une perte**, et rend son identifiant (`plan-stock.md`, § 5.8).
 * Sous le seuil d'approbation, ses pièces sortent aussitôt ; au-dessus, elle
 * attend une autre personne. Le disponible se vérifie dans les deux cas.
 *
 * @throws {StockShortageError} des pièces réservées, ou absentes de l'adresse.
 */
@CommandHandler(DeclareWriteOffCommand)
export class DeclareWriteOffHandler implements ICommandHandler<DeclareWriteOffCommand, string> {
  constructor(
    private readonly writeOffs: WriteOffRepository,
    private readonly locations: StockLocationRepository,
    private readonly thresholds: ApprovalThresholdRepository,
    private readonly stock: FreeStock,
    private readonly numbering: StockDocumentNumbering,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ payload, staffUserId, intentKey }: DeclareWriteOffCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.stock-write-off.declare",
        subject: intentSubject("folie-shop-stock-write-off", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const id = await this.declare(payload, staffUserId);
          await seal(id);
          return id;
        }),
    );
  }

  private async declare(payload: DeclareWriteOffPayload, by: string): Promise<string> {
    const location = await requireLocation(this.locations, payload.locationId);
    const host =
      location.hostedInId === null
        ? null
        : await requireLocation(this.locations, location.hostedInId);
    const at = this.clock.now();
    const year = Number(instantToLocal(at).day.slice(0, 4));
    const draft = { ...payload, location, host, by, at, id: this.ids.next() };
    // Refuse une déclaration mal formée avant de rien verrouiller ni numéroter.
    WriteOff.declare({ ...draft, reference: "", needsApproval: true });
    const values = await this.stock.claim(location, payload.lines);
    const threshold = await this.thresholds.load();
    const writeOff = WriteOff.declare({
      ...draft,
      reference: stockDocumentReference(
        "write_off",
        year,
        await this.numbering.next("write_off", year),
      ),
      needsApproval: threshold.requiresApprovalOf(
        payload.lines.map((line) => weightOf([line], values)),
      ),
    });
    if (writeOff.status === "posted") {
      await this.stock.post(writeOff);
    }
    await this.writeOffs.save(writeOff);
    await this.journalDeclared(writeOff, location);
    return writeOff.id;
  }

  private journalDeclared(writeOff: WriteOff, location: StockLocation): Promise<void> {
    const { reason, note, status } = writeOff.toPersistence();
    return this.journal.append({
      type: WRITE_OFF_FACTS.declared,
      subjectType: WRITE_OFF_SUBJECT,
      subjectId: writeOff.id,
      payload: {
        subjectLabel: writeOff.reference,
        locationId: location.id,
        location: location.name,
        reason,
        note,
        awaitingApproval: status === "pending_approval",
        lines: writeOff.lines.map(({ binId, sku, quantity }) => ({ binId, sku, quantity })),
      },
    });
  }
}
