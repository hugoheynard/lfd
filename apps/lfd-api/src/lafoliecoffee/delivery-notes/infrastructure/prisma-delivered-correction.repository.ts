import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { DeliveredCorrection } from "../domain/entities/delivered-correction.js";
import { DeliveredCorrectionRepository } from "../domain/ports/delivered-correction.repository.js";
import {
  DeliveredCorrectionsReader,
  type CorrectedDeparture,
} from "../domain/ports/delivered-corrections.reader.js";
import { correctedDepartingOf, departingColumnOf } from "./delivered-correction.rows.js";
import { correctedGesturesOf, gesturesColumnOf } from "./delivered-correction-gestures.column.js";

/** L'ancienne correction n'était plus vivante en base : une autre écriture est passée sous le verrou. */
export class ReplacedCorrectionRaceError extends TechnicalError {
  constructor(orderId: string) {
    super(
      "delivery_notes.correction.replaced_race",
      `La correction vivante du livré de la commande ${orderId} n'était plus vivante au remplacement : ` +
        "rien n'a été écrit. Signalez-le à l'équipe technique avec ce numéro.",
    );
  }
}

/**
 * `delivery_note_correction`, par le client routé : l'écriture rejoint l'unité
 * de travail du geste. Les deux ports (l'écriture du guichet, la lecture des
 * écrivains du bon) sur un seul adaptateur.
 */
@Injectable()
export class PrismaDeliveredCorrectionRepository
  extends DeliveredCorrectionRepository
  implements DeliveredCorrectionsReader
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async liveOf(orderId: string): Promise<DeliveredCorrection | null> {
    const row = await this.prisma.deliveryNoteCorrection.findFirst({
      where: { orderId, replacedAt: null },
    });
    return row === null
      ? null
      : DeliveredCorrection.rehydrate({
          id: row.id,
          orderId: row.orderId,
          departing: correctedDepartingOf(row.orderId, row.departing),
          gestures: correctedGesturesOf(row.orderId, row.gestures),
          reasonCode: row.reasonCode,
          reason: row.reason,
          recordedByStaffId: row.recordedByStaffId,
          recordedAt: row.recordedAt,
          proposalId: row.proposalId,
          replacesId: row.replacesId,
          replacedAt: row.replacedAt,
        });
  }

  /** L'UPDATE de l'ancienne, conditionné sur « encore vivante », puis l'INSERT. */
  async save(correction: DeliveredCorrection, replaced: DeliveredCorrection | null): Promise<void> {
    const state = correction.toState();
    if (replaced !== null) {
      const old = replaced.toState();
      const { count } = await this.prisma.deliveryNoteCorrection.updateMany({
        where: { id: old.id, replacedAt: null },
        data: { replacedAt: old.replacedAt },
      });
      if (count !== 1) {
        throw new ReplacedCorrectionRaceError(state.orderId);
      }
    }
    await this.prisma.deliveryNoteCorrection.create({
      data: {
        ...state,
        departing: departingColumnOf(state.departing),
        gestures: gesturesColumnOf(state.gestures),
      },
    });
  }

  async liveDepartingFor(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, CorrectedDeparture>> {
    if (orderIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.deliveryNoteCorrection.findMany({
      where: { orderId: { in: [...orderIds] }, replacedAt: null },
      select: { orderId: true, departing: true, gestures: true },
    });
    return new Map(
      rows.map((row) => [
        row.orderId,
        {
          departing: correctedDepartingOf(row.orderId, row.departing),
          gestures: correctedGesturesOf(row.orderId, row.gestures),
        },
      ]),
    );
  }
}
