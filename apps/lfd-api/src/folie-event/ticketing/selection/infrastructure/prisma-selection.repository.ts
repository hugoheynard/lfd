import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SeatHoldAlreadyReleasedError } from "../domain/selection-errors.js";
import { Selection } from "../domain/selection.js";
import { termsColumns } from "../../terms/infrastructure/terms-columns.js";
import { savePromoUse } from "./prisma-promo-uses.js";
import { billingColumn, holdRow, toSelectionSnapshot, WITH_HOLDS } from "./selection.mapper.js";

@Injectable()
export class PrismaSelectionRepository extends SelectionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** `ON CONFLICT DO NOTHING` : l'unicité partielle par adresse refuse sans lever. */
  async add(selection: Selection): Promise<boolean> {
    // Une sélection neuve n'a ni garde enregistrée ailleurs ni code : seules ses colonnes.
    const { holds, promo: _promo, billing, terms, ...row } = selection.snapshot();
    const { count } = await this.prisma.folieEventSelection.createMany({
      data: [{ ...row, billing: billingColumn(billing), ...termsColumns(terms) }],
      skipDuplicates: true,
    });
    if (count === 1 && holds.length > 0) {
      await this.prisma.folieEventSeatHold.createMany({
        data: holds.map((hold) => holdRow(selection.snapshot(), hold)),
      });
    }
    return count === 1;
  }

  async loadForUpdate(selectionId: string): Promise<Selection | null> {
    const locked = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."selection" WHERE "id" = ${selectionId} FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    const row = await this.prisma.folieEventSelection.findUnique({
      where: { id: selectionId },
      include: WITH_HOLDS,
    });
    return row === null ? null : Selection.restore(toSelectionSnapshot(row));
  }

  /**
   * Les gardes neuves s'insèrent ; une garde que la sélection vient de faire
   * bouger (`held → paying | released`, `paying → converted | released`)
   * s'écrit par `UPDATE … WHERE state = <l'état relu>`, et chacune doit l'être
   * réellement : une seule écriture rend une garde, ou la convertit. Puis
   * l'utilisation du code, en dernier ({@link savePromoUse}).
   */
  async save(selection: Selection): Promise<void> {
    const snapshot = selection.snapshot();
    const stored = await this.prisma.folieEventSeatHold.findMany({
      where: { selectionId: snapshot.id, legalEntityId: snapshot.legalEntityId },
      select: { id: true, state: true },
    });
    const storedState = new Map(stored.map(({ id, state }) => [id, state]));
    const fresh = snapshot.holds.filter(({ id }) => !storedState.has(id));
    for (const hold of snapshot.holds) {
      const before = storedState.get(hold.id);
      if (before === undefined || before === hold.state) {
        continue;
      }
      const { count } = await this.prisma.folieEventSeatHold.updateMany({
        where: { id: hold.id, legalEntityId: snapshot.legalEntityId, state: before },
        data: { state: hold.state, releasedAt: hold.releasedAt },
      });
      if (count !== 1) {
        throw new SeatHoldAlreadyReleasedError();
      }
    }
    if (fresh.length > 0) {
      await this.prisma.folieEventSeatHold.createMany({
        data: fresh.map((hold) => holdRow(snapshot, hold)),
      });
    }
    await this.prisma.folieEventSelection.update({
      where: { id: snapshot.id },
      data: {
        name: snapshot.name,
        language: snapshot.language,
        state: snapshot.state,
        expiredAt: snapshot.expiredAt,
        payingUntil: snapshot.payingUntil,
        billing: billingColumn(snapshot.billing),
        ...termsColumns(snapshot.terms),
      },
    });
    await savePromoUse(this.prisma, snapshot);
  }
}
