import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { paidUnitPriceCents, totalCentsOf } from "../domain/promo-use.js";
import { Selection } from "../domain/selection.js";
import { assertSecretOpens } from "./selection-support.js";
import type { FolieEventSelectionView } from "./selection.views.js";

export class GetSelectionQuery {
  constructor(
    readonly selectionId: string,
    readonly secret: string | null,
  ) {}
}

/**
 * **Ma sélection** (`plan-e4.md`, § 9) : les places gardées, leurs prix figés
 * et payés, le code posé, l'échéance et le total remise déduite. Une sélection dont l'échéance est passée se lit
 * `expired`, sans ligne, même avant que le balayage ne rende ses places : la
 * lecture n'écrit rien.
 */
@QueryHandler(GetSelectionQuery)
export class GetSelectionHandler implements IQueryHandler<
  GetSelectionQuery,
  FolieEventSelectionView
> {
  constructor(
    private readonly reader: SelectionReader,
    private readonly secrets: SelectionSecrets,
    private readonly clock: Clock,
  ) {}

  /** @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection. */
  async execute({ selectionId, secret }: GetSelectionQuery): Promise<FolieEventSelectionView> {
    const found = assertSecretOpens(this.secrets, await this.reader.byId(selectionId), secret);
    const selection = Selection.restore(found);
    const due = selection.isDueAt(this.clock.now());
    const holds = due ? [] : selection.liveHolds;
    const { promo } = found;
    const live = due || promo?.state === "released" ? null : promo;
    const totalCents = totalCentsOf(holds, live);
    const fullCents = holds.reduce((sum, hold) => sum + hold.count * hold.unitPriceCents, 0);
    return {
      id: found.id,
      state: due ? "expired" : found.state,
      expiresAt: found.expiresAt.toISOString(),
      lines: holds.map((hold) => ({
        id: hold.id,
        sessionId: hold.sessionId,
        ticketTypeId: hold.ticketTypeId,
        count: hold.count,
        unitPriceCents: hold.unitPriceCents,
        paidUnitPriceCents: paidUnitPriceCents(hold, live),
        vatRatePercent: hold.vatRatePercent,
      })),
      totalCents,
      discountCents: fullCents - totalCents,
      promo: live === null ? null : { code: live.code, ticketTypeIds: live.ticketTypeIds },
      billing: found.billing,
    };
  }
}
